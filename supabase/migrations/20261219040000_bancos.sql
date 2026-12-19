-- Bancos conectados pelo Pluggy Passport (uso pessoal).
-- Cada pessoa guarda as próprias credenciais: o Client ID aqui e o Client Secret
-- criptografado no Vault. Só a função de sincronização (servidor) lê o segredo.
-- O que vem do banco (contas, cartões, compras) fica visível para o espaço todo.

create table private.pluggy_links (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  client_id text not null check (client_id ~ '^[0-9a-fA-F-]{36}$'),
  secret_id uuid not null,
  item_ids text[] not null default '{}',
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  pluggy_account_id text not null unique,
  item_id text not null,
  institution text not null,
  kind text not null check (kind in ('bank', 'credit')),
  name text not null,
  number text,
  balance_cents bigint,
  credit_limit_cents bigint,
  available_limit_cents bigint,
  bill_cents bigint,
  bill_due_date date,
  updated_at timestamptz not null default now()
);

create index bank_accounts_household_idx on public.bank_accounts (household_id);

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  account_id uuid not null references public.bank_accounts (id) on delete cascade,
  pluggy_tx_id text not null unique,
  occurred_on date not null,
  description text not null,
  amount_cents bigint not null check (amount_cents >= 0),
  direction text not null check (direction in ('out', 'in')),
  category text,
  created_at timestamptz not null default now()
);

create index bank_transactions_household_date_idx on public.bank_transactions (household_id, occurred_on desc);

alter table public.bank_accounts enable row level security;
alter table public.bank_transactions enable row level security;

create policy bank_accounts_select_member on public.bank_accounts
  for select to authenticated using (public.is_member(household_id));
create policy bank_transactions_select_member on public.bank_transactions
  for select to authenticated using (public.is_member(household_id));

revoke all on public.bank_accounts, public.bank_transactions from anon, authenticated;
grant select on public.bank_accounts, public.bank_transactions to authenticated;

-- Salvar (ou trocar) as credenciais de quem está logado.
create or replace function public.save_pluggy_link(p_client_id text, p_client_secret text, p_item_ids text[] default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_household uuid;
  v_secret uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select m.household_id into v_household from public.household_members m where m.user_id = v_user limit 1;
  if v_household is null then
    raise exception 'no_household' using errcode = 'P0001';
  end if;
  p_client_id := btrim(p_client_id);
  p_client_secret := btrim(p_client_secret);
  if p_client_id !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'invalid_client_id' using errcode = 'P0001';
  end if;
  if char_length(p_client_secret) not between 10 and 300 then
    raise exception 'invalid_client_secret' using errcode = 'P0001';
  end if;
  p_item_ids := coalesce(p_item_ids, '{}');
  if cardinality(p_item_ids) > 10
     or exists (select 1 from unnest(p_item_ids) i where i !~ '^[0-9a-fA-F-]{36}$') then
    raise exception 'invalid_item_ids' using errcode = 'P0001';
  end if;

  select l.secret_id into v_secret from private.pluggy_links l where l.user_id = v_user;
  if v_secret is null then
    v_secret := vault.create_secret(p_client_secret, 'pluggy:' || v_user::text, 'Pluggy Passport (ProFinance)');
    insert into private.pluggy_links (user_id, household_id, client_id, secret_id, item_ids)
    values (v_user, v_household, p_client_id, v_secret, p_item_ids);
  else
    perform vault.update_secret(v_secret, p_client_secret);
    update private.pluggy_links
      set client_id = p_client_id, household_id = v_household, last_error = null,
          item_ids = case when cardinality(p_item_ids) > 0 then p_item_ids else item_ids end
      where user_id = v_user;
  end if;
end $$;

-- Situação da conexão de quem está logado (sem nada secreto).
create or replace function public.pluggy_link_status()
returns table (connected boolean, last_sync_at timestamptz, last_error text, item_count int)
language sql stable security definer set search_path = '' as $$
  select true, l.last_sync_at, l.last_error, cardinality(l.item_ids) from private.pluggy_links l where l.user_id = auth.uid()
$$;

-- Desconectar: apaga o segredo, a ligação e os dados que vieram dos bancos dessa pessoa.
create or replace function public.remove_pluggy_link()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_secret uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select l.secret_id into v_secret from private.pluggy_links l where l.user_id = v_user;
  delete from private.pluggy_links where user_id = v_user;
  if v_secret is not null then
    delete from vault.secrets where id = v_secret;
  end if;
  delete from public.bank_accounts where owner_id = v_user;
end $$;

revoke all on function public.save_pluggy_link(text, text, text[]) from public, anon;
revoke all on function public.pluggy_link_status() from public, anon;
revoke all on function public.remove_pluggy_link() from public, anon;
grant execute on function public.save_pluggy_link(text, text, text[]) to authenticated;
grant execute on function public.pluggy_link_status() to authenticated;
grant execute on function public.remove_pluggy_link() to authenticated;

-- Busca nos bancos duas vezes por dia (7h e 19h de Brasília), antes do lembrete das 8h.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule(
      'profinance-bancos',
      '0 10,22 * * *',
      $job$
        select net.http_post(
          url := 'https://pqtcfzlkrmmkxhlnmcsk.supabase.co/functions/v1/pluggy-sync-all',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (select cron_secret from private.push_config where id)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000
        );
      $job$
    );
  end if;
end $$;
