-- Fatura do cartão sem duplicar: uma conta por cartão e mês.
-- Se a fatura daquele mês já existe no Início (lançada à mão, importada ou da repetição),
-- a pessoa escolhe juntar: a conta existente passa a ser a do cartão (chave card:...), sem criar outra.
-- Conta já paga não muda de valor; cancelada não entra.
-- Roda com o dono da função (a chave de origem das contas não é editável por ninguém direto),
-- então confere aqui mesmo que o cartão é do espaço de quem chamou.

drop function if exists public.save_card_bill(uuid, bigint, date, bigint, text);

create or replace function public.save_card_bill(
  p_card uuid,
  p_amount_cents bigint,
  p_due date,
  p_free_cents bigint default null,
  p_description text default null,
  p_merge uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card public.bank_accounts;
  v_env uuid;
  v_key text;
  v_month date;
  v_desc text;
  v_bill uuid;
  v_status public.bill_status;
begin
  select * into v_card from public.bank_accounts where id = p_card and kind = 'credit';
  if not found or not public.is_member(v_card.household_id) then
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

  v_key := 'card:' || p_card::text || ':' || to_char(p_due, 'YYYY-MM');
  v_month := date_trunc('month', p_due)::date;

  -- 1) Já existe a conta deste cartão neste mês: só atualiza (se ainda não foi paga).
  select b.id into v_bill from public.bills b where b.household_id = v_card.household_id and b.source_key = v_key;
  if v_bill is not null then
    update public.bills set amount_cents = p_amount_cents, due_date = p_due
     where id = v_bill and status not in ('paid', 'canceled');
    return v_bill;
  end if;

  -- 2) A pessoa escolheu juntar com uma fatura que já estava no Início.
  if p_merge is not null then
    select b.status into v_status
      from public.bills b
     where b.id = p_merge
       and b.household_id = v_card.household_id
       and b.direction = 'payable'
       and b.reference_month = v_month
       and b.status <> 'canceled'
       and (b.source_key is null or b.source_key not like 'card:%');
    if not found then
      raise exception 'invalid_merge';
    end if;
    update public.bills
       set source_key = v_key, card_bank = v_card.institution, card_owner = v_card.owner_id
     where id = p_merge;
    if v_status <> 'paid' then
      update public.bills set amount_cents = p_amount_cents, due_date = p_due where id = p_merge;
    end if;
    return p_merge;
  end if;

  if p_amount_cents = 0 then
    return null;
  end if;

  -- 3) Nova conta da fatura.
  v_env := coalesce(
    v_card.environment_id,
    (select e.id from public.environments e
      where e.household_id = v_card.household_id and not e.archived
      order by e.sort nulls last, e.created_at limit 1)
  );
  v_desc := left(coalesce(nullif(btrim(p_description), ''), 'Fatura ' || v_card.institution), 120);

  insert into public.bills (
    household_id, environment_id, direction, description, amount_cents, reference_month, due_date,
    status, card_bank, card_owner, source_key, created_by
  ) values (
    v_card.household_id, v_env, 'payable', v_desc, p_amount_cents, v_month, p_due,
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
revoke all on function public.save_card_bill(uuid, bigint, date, bigint, text, uuid) from public, anon;
grant execute on function public.save_card_bill(uuid, bigint, date, bigint, text, uuid) to authenticated;
