-- Cartões e contas sem conexão com banco: a pessoa cadastra e atualiza (digitando, print ou PDF).
-- O MeuPluggy saiu do app: sem busca automática, sem chave guardada, sem vínculo.

-- 1) Para a busca de hora em hora
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'profinance-bancos') then
    perform cron.unschedule('profinance-bancos');
  end if;
end $$;

drop function if exists public.save_pluggy_link(text, text, text[]);
drop function if exists public.pluggy_link_status();
drop function if exists public.remove_pluggy_link();
drop table if exists private.pluggy_links;

-- 2) Contas e cartões cadastrados à mão
alter table public.bank_accounts
  alter column pluggy_account_id drop not null,
  alter column item_id drop not null,
  add column if not exists due_day smallint check (due_day between 1 and 31),
  add column if not exists environment_id uuid references public.environments (id) on delete set null;

alter table public.bank_accounts
  add constraint bank_accounts_manual_values check (
    coalesce(credit_limit_cents, 0) >= 0
    and coalesce(available_limit_cents, 0) >= 0
    and coalesce(bill_cents, 0) >= 0
    and char_length(institution) between 1 and 40
    and char_length(name) between 1 and 40
  ) not valid;

-- O dono precisa ser do mesmo espaço; o ambiente também.
create or replace function public.bank_account_refs_ok(p_household uuid, p_owner uuid, p_environment uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.household_members m where m.household_id = p_household and m.user_id = p_owner)
     and (p_environment is null
          or exists (select 1 from public.environments e where e.id = p_environment and e.household_id = p_household));
$$;
revoke all on function public.bank_account_refs_ok(uuid, uuid, uuid) from public, anon;
grant execute on function public.bank_account_refs_ok(uuid, uuid, uuid) to authenticated;

create policy bank_accounts_insert_member on public.bank_accounts for insert to authenticated
  with check (
    public.is_member(household_id)
    and pluggy_account_id is null
    and public.bank_account_refs_ok(household_id, owner_id, environment_id)
  );
create policy bank_accounts_update_member on public.bank_accounts for update to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id) and public.bank_account_refs_ok(household_id, owner_id, environment_id));
create policy bank_accounts_delete_member on public.bank_accounts for delete to authenticated
  using (public.is_member(household_id));

grant insert (household_id, owner_id, environment_id, institution, kind, name, balance_cents, credit_limit_cents,
              available_limit_cents, bill_cents, bill_due_date, close_day, due_day, brand_color, data_at)
  on public.bank_accounts to authenticated;
grant update (owner_id, environment_id, institution, name, balance_cents, credit_limit_cents, available_limit_cents,
              bill_cents, bill_due_date, close_day, due_day, brand_color, data_at, updated_at)
  on public.bank_accounts to authenticated;
grant delete on public.bank_accounts to authenticated;

-- 3) Atualizar a fatura: grava no cartão e cria/atualiza a conta "Fatura" do mês do vencimento no Início.
--    Uma conta por cartão e mês (source_key); conta já paga ou cancelada não muda.
create or replace function public.save_card_bill(
  p_card uuid,
  p_amount_cents bigint,
  p_due date,
  p_free_cents bigint default null,
  p_description text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_card public.bank_accounts;
  v_env uuid;
  v_key text;
  v_desc text;
  v_bill uuid;
begin
  select * into v_card from public.bank_accounts where id = p_card and kind = 'credit';
  if not found then
    raise exception 'not_found';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 or p_amount_cents > 100000000000 then
    raise exception 'invalid_amount';
  end if;
  if p_due is null or p_due < current_date - 400 or p_due > current_date + 400 then
    raise exception 'invalid_due';
  end if;
  if p_free_cents is not null and (p_free_cents < 0 or p_free_cents > 100000000000) then
    raise exception 'invalid_free';
  end if;

  update public.bank_accounts
     set bill_cents = p_amount_cents,
         bill_due_date = p_due,
         available_limit_cents = coalesce(p_free_cents, available_limit_cents),
         data_at = now(),
         updated_at = now()
   where id = p_card;

  if p_amount_cents = 0 then
    return null;
  end if;

  v_env := coalesce(
    v_card.environment_id,
    (select e.id from public.environments e
      where e.household_id = v_card.household_id and not e.archived
      order by e.sort nulls last, e.created_at limit 1)
  );
  v_key := 'card:' || p_card::text || ':' || to_char(p_due, 'YYYY-MM');
  v_desc := left(coalesce(nullif(btrim(p_description), ''), 'Fatura ' || v_card.institution), 120);

  insert into public.bills (
    household_id, environment_id, direction, description, amount_cents, reference_month, due_date,
    status, card_bank, card_owner, source_key, created_by
  ) values (
    v_card.household_id, v_env, 'payable', v_desc, p_amount_cents, date_trunc('month', p_due)::date, p_due,
    'open', v_card.institution, v_card.owner_id, v_key, auth.uid()
  )
  on conflict (household_id, source_key) do update
     set amount_cents = excluded.amount_cents,
         due_date = excluded.due_date
   where public.bills.status not in ('paid', 'canceled')
  returning id into v_bill;

  return v_bill;
end;
$$;
revoke all on function public.save_card_bill(uuid, bigint, date, bigint, text) from public, anon;
grant execute on function public.save_card_bill(uuid, bigint, date, bigint, text) to authenticated;
