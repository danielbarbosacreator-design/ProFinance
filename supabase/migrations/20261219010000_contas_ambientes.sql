-- ProFinance — ambientes financeiros, contas a pagar/receber, recorrências,
-- lançamentos de negócio e metas de lucro.
-- Regra: nada de valor ou data inventados. amount_cents nulo = "a informar"; due_date nulo = "sem data".

-- ---------------------------------------------------------------------------
-- Ambientes (Pessoal e familiar, empresas, outras atividades)
-- ---------------------------------------------------------------------------
create type public.environment_kind as enum ('personal', 'business', 'other');

create table public.environments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind public.environment_kind not null default 'personal',
  -- saldo informado pela pessoa em uma data; o saldo atual é calculado a partir dele
  opening_balance_cents bigint,
  opening_balance_on date,
  archived boolean not null default false,
  sort smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (household_id, name),
  check ((opening_balance_cents is null) = (opening_balance_on is null))
);

create or replace function public.create_default_environment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.environments (household_id, name, kind, sort)
  values (new.id, 'Pessoal e familiar', 'personal', 0)
  on conflict (household_id, name) do nothing;
  return new;
end;
$$;

create trigger households_default_environment
  after insert on public.households
  for each row execute function public.create_default_environment();

-- Ambiente (e categoria) precisam ser do mesmo casal da linha
create or replace function public.check_row_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.environment_id is not null and not exists (
    select 1 from public.environments e where e.id = new.environment_id and e.household_id = new.household_id
  ) then
    raise exception 'invalid_environment' using errcode = 'P0001';
  end if;
  -- IF aninhado: só lê category_id nas tabelas que têm a coluna
  if tg_table_name in ('bills', 'recurring_rules') then
    if new.category_id is not null and not exists (
      select 1 from public.categories c
      where c.id = new.category_id and (c.household_id is null or c.household_id = new.household_id)
    ) then
      raise exception 'invalid_category' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Recorrências (receitas e despesas que se repetem)
-- ---------------------------------------------------------------------------
create type public.bill_direction as enum ('payable', 'receivable');
create type public.recurrence_frequency as enum ('monthly', 'daily');

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  environment_id uuid not null references public.environments (id) on delete restrict,
  direction public.bill_direction not null,
  description text not null check (char_length(description) between 1 and 120),
  category_id uuid references public.categories (id) on delete set null,
  amount_cents bigint check (amount_cents > 0),          -- nulo = valor variável
  day_of_month smallint check (day_of_month between 1 and 31), -- nulo = sem dia fixo
  frequency public.recurrence_frequency not null default 'monthly',
  starts_on date not null default current_date,
  active boolean not null default true,
  notes text check (char_length(notes) <= 500),
  source_key text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (household_id, source_key)
);

-- ---------------------------------------------------------------------------
-- Contas a pagar e a receber
-- ---------------------------------------------------------------------------
create type public.bill_status as enum ('open', 'paid', 'renegotiating', 'canceled');

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  environment_id uuid not null references public.environments (id) on delete restrict,
  direction public.bill_direction not null default 'payable',
  description text not null check (char_length(description) between 1 and 120),
  category_id uuid references public.categories (id) on delete set null,
  amount_cents bigint check (amount_cents > 0),  -- nulo = "a informar"
  reference_month date not null check (extract(day from reference_month) = 1), -- mês de competência
  due_date date,                                  -- nulo = "sem data"
  status public.bill_status not null default 'open',
  installment_number smallint check (installment_number >= 1),
  installment_total smallint check (installment_total >= 1),
  notes text check (char_length(notes) <= 500),   -- observação original, preservada
  recurring_rule_id uuid references public.recurring_rules (id) on delete set null,
  source_key text,                                 -- chave de importação (evita duplicar)
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, source_key),
  check (installment_number is null or installment_total is null or installment_number <= installment_total)
);

create index bills_household_month_idx on public.bills (household_id, reference_month);
create index bills_household_due_idx on public.bills (household_id, due_date);

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  paid_on date not null default current_date,
  note text check (char_length(note) <= 200),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create index bill_payments_bill_idx on public.bill_payments (bill_id);

create or replace function public.bills_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Pagamento herda o casal da conta
create or replace function public.bill_payments_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_household uuid;
begin
  select household_id into v_household from public.bills where id = new.bill_id;
  if v_household is null then
    raise exception 'invalid_bill' using errcode = 'P0001';
  end if;
  new.household_id := v_household;
  return new;
end;
$$;

-- Status acompanha os pagamentos: quitou -> paga; desfez -> volta a aberta
create or replace function public.bill_payments_sync_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bill uuid := coalesce(new.bill_id, old.bill_id);
  v_amount bigint;
  v_status public.bill_status;
  v_paid bigint;
begin
  select amount_cents, status into v_amount, v_status from public.bills where id = v_bill;
  if v_status = 'canceled' then
    return null;
  end if;
  select coalesce(sum(amount_cents), 0) into v_paid from public.bill_payments where bill_id = v_bill;

  if v_amount is not null and v_paid >= v_amount and v_status <> 'paid' then
    update public.bills set status = 'paid' where id = v_bill;
  elsif v_status = 'paid' and v_amount is not null and v_paid < v_amount and tg_op = 'DELETE' then
    update public.bills set status = 'open' where id = v_bill;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lançamentos de negócio (ex.: Pro Creator)
-- ---------------------------------------------------------------------------
create type public.business_entry_type as enum ('revenue', 'ad_spend', 'platform_fee', 'operating_cost', 'withdrawal');

create table public.business_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  environment_id uuid not null references public.environments (id) on delete restrict,
  entry_date date not null default current_date,
  type public.business_entry_type not null,
  source text check (char_length(source) <= 60),  -- ex.: "Vitalício", "Stripe", "Meta Ads"
  is_recurring boolean not null default false,     -- receita recorrente (assinaturas)
  amount_cents bigint not null check (amount_cents > 0),
  notes text check (char_length(notes) <= 300),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create index business_entries_env_date_idx on public.business_entries (environment_id, entry_date);

-- ---------------------------------------------------------------------------
-- Metas de lucro líquido diário
-- ---------------------------------------------------------------------------
create table public.profit_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  environment_id uuid references public.environments (id) on delete cascade, -- nulo = todos os negócios
  starts_on date not null,
  ends_on date not null,
  daily_min_cents bigint not null check (daily_min_cents > 0),
  daily_ideal_cents bigint not null,
  objective text check (char_length(objective) <= 200),
  source_key text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (household_id, source_key),
  check (ends_on >= starts_on),
  check (daily_ideal_cents >= daily_min_cents)
);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger recurring_rules_refs before insert or update on public.recurring_rules
  for each row execute function public.check_row_refs();
create trigger bills_refs before insert or update on public.bills
  for each row execute function public.check_row_refs();
create trigger bills_touch before update on public.bills
  for each row execute function public.bills_touch();
create trigger business_entries_refs before insert or update on public.business_entries
  for each row execute function public.check_row_refs();
create trigger profit_goals_refs before insert or update on public.profit_goals
  for each row execute function public.check_row_refs();
create trigger bill_payments_household before insert on public.bill_payments
  for each row execute function public.bill_payments_before_insert();
create trigger bill_payments_status after insert or delete on public.bill_payments
  for each row execute function public.bill_payments_sync_status();

-- ---------------------------------------------------------------------------
-- Funções de negócio
-- ---------------------------------------------------------------------------

-- Registra pagamento (total ou parcial). Se a conta estava "a informar",
-- o valor pago passa a ser o valor da conta.
create or replace function public.register_payment(
  p_bill uuid,
  p_amount_cents bigint,
  p_paid_on date default current_date,
  p_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bill public.bills%rowtype;
  v_id uuid;
begin
  select * into v_bill from public.bills where id = p_bill;
  if not found then
    raise exception 'invalid_bill' using errcode = 'P0001';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  if v_bill.status = 'canceled' then
    raise exception 'bill_canceled' using errcode = 'P0001';
  end if;

  if v_bill.amount_cents is null then
    update public.bills set amount_cents = p_amount_cents where id = p_bill;
  end if;

  insert into public.bill_payments (bill_id, household_id, amount_cents, paid_on, note, created_by)
  values (p_bill, v_bill.household_id, p_amount_cents, coalesce(p_paid_on, current_date), p_note, (select auth.uid()))
  returning id into v_id;

  return v_id;
end;
$$;

-- Gera as contas do mês a partir das recorrências mensais com valor fixo.
-- Pode rodar quantas vezes quiser: não duplica.
create or replace function public.generate_recurring_bills(p_month date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household uuid := public.current_household();
  v_month date := date_trunc('month', p_month)::date;
  v_last int := extract(day from (v_month + interval '1 month - 1 day'))::int;
  v_count int;
begin
  if v_household is null then
    return 0;
  end if;

  insert into public.bills (
    household_id, environment_id, direction, description, category_id, amount_cents,
    reference_month, due_date, recurring_rule_id, source_key, created_by
  )
  select r.household_id, r.environment_id, r.direction, r.description, r.category_id, r.amount_cents,
         v_month,
         case when r.day_of_month is null then null
              else make_date(extract(year from v_month)::int, extract(month from v_month)::int, least(r.day_of_month, v_last)) end,
         r.id,
         'rule:' || r.id || ':' || to_char(v_month, 'YYYY-MM'),
         (select auth.uid())
  from public.recurring_rules r
  where r.household_id = v_household
    and r.active
    and r.frequency = 'monthly'
    and r.amount_cents is not null
    and date_trunc('month', r.starts_on) <= v_month
    -- já existe conta desta recorrência no mês (gerada antes ou importada)? não cria outra
    and not exists (
      select 1 from public.bills b where b.recurring_rule_id = r.id and b.reference_month = v_month
    )
  on conflict (household_id, source_key) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Importação administrativa (roda só com a chave de serviço / no SQL Editor).
-- Vincula tudo à conta do e-mail informado. Idempotente: rodar de novo não duplica
-- e não sobrescreve o que a pessoa já alterou no app.
create or replace function public.admin_import(p_email text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_household uuid;
  v_env_map jsonb := '{}'::jsonb;
  v_env record;
  v_env_id uuid;
  v_item jsonb;
  v_ins_bills int := 0;
  v_ins_rules int := 0;
  v_ins_goals int := 0;
  v_n int;
  v_prefix text := p_payload ->> 'source_prefix';
  v_result jsonb;
begin
  if v_prefix is null or v_prefix = '' then
    raise exception 'missing_source_prefix';
  end if;

  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'user_not_found: a pessoa precisa entrar no app uma vez antes da importação';
  end if;

  if p_payload ? 'display_name' then
    update public.profiles set display_name = p_payload ->> 'display_name' where id = v_user;
  end if;

  select household_id into v_household from public.household_members where user_id = v_user;
  if v_household is null then
    insert into public.households (name, created_by)
    values (coalesce(p_payload ->> 'household_name', 'Meu financeiro'), v_user)
    returning id into v_household;
    insert into public.household_members (household_id, user_id, role) values (v_household, v_user, 'owner');
  end if;

  -- ambientes (por nome)
  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'environments', '[]'::jsonb)) loop
    insert into public.environments (household_id, name, kind, sort)
    values (v_household, v_item ->> 'name', (v_item ->> 'kind')::public.environment_kind, coalesce((v_item ->> 'sort')::smallint, 0))
    on conflict (household_id, name) do nothing;
    select id into v_env_id from public.environments where household_id = v_household and name = v_item ->> 'name';
    v_env_map := v_env_map || jsonb_build_object(v_item ->> 'key', v_env_id);
  end loop;

  -- recorrências
  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'recurring', '[]'::jsonb)) loop
    insert into public.recurring_rules (
      household_id, environment_id, direction, description, amount_cents, day_of_month,
      frequency, starts_on, notes, source_key, created_by
    ) values (
      v_household, (v_env_map ->> (v_item ->> 'env'))::uuid, (v_item ->> 'direction')::public.bill_direction,
      v_item ->> 'description', (v_item ->> 'amount_cents')::bigint, (v_item ->> 'day_of_month')::smallint,
      coalesce(v_item ->> 'frequency', 'monthly')::public.recurrence_frequency,
      (v_item ->> 'starts_on')::date, v_item ->> 'notes',
      v_prefix || ':rule:' || (v_item ->> 'key'), v_user
    ) on conflict (household_id, source_key) do nothing;
    get diagnostics v_n = row_count;
    v_ins_rules := v_ins_rules + v_n;
  end loop;

  -- contas do período (inclui as receitas previstas do mês, geradas a partir das recorrências)
  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'bills', '[]'::jsonb)) loop
    insert into public.bills (
      household_id, environment_id, direction, description, amount_cents, reference_month, due_date,
      status, installment_number, installment_total, notes, recurring_rule_id, source_key, created_by
    ) values (
      v_household, (v_env_map ->> (v_item ->> 'env'))::uuid, (v_item ->> 'direction')::public.bill_direction,
      v_item ->> 'description', (v_item ->> 'amount_cents')::bigint, (v_item ->> 'reference_month')::date,
      (v_item ->> 'due_date')::date, (v_item ->> 'status')::public.bill_status,
      (v_item ->> 'installment_number')::smallint, (v_item ->> 'installment_total')::smallint,
      v_item ->> 'notes',
      (select id from public.recurring_rules where household_id = v_household and source_key = v_prefix || ':rule:' || (v_item ->> 'rule')),
      v_prefix || ':bill:' || (v_item ->> 'key'), v_user
    ) on conflict (household_id, source_key) do nothing;
    get diagnostics v_n = row_count;
    v_ins_bills := v_ins_bills + v_n;
  end loop;

  -- metas
  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'goals', '[]'::jsonb)) loop
    insert into public.profit_goals (
      household_id, environment_id, starts_on, ends_on, daily_min_cents, daily_ideal_cents, objective, source_key, created_by
    ) values (
      v_household, (v_env_map ->> (v_item ->> 'env'))::uuid, (v_item ->> 'starts_on')::date, (v_item ->> 'ends_on')::date,
      (v_item ->> 'daily_min_cents')::bigint, (v_item ->> 'daily_ideal_cents')::bigint, v_item ->> 'objective',
      v_prefix || ':goal:' || (v_item ->> 'key'), v_user
    ) on conflict (household_id, source_key) do nothing;
    get diagnostics v_n = row_count;
    v_ins_goals := v_ins_goals + v_n;
  end loop;

  -- validação: totais do que está no banco para esta importação (contas a pagar)
  select jsonb_build_object(
    'household_id', v_household,
    'inserted', jsonb_build_object('bills', v_ins_bills, 'recurring', v_ins_rules, 'goals', v_ins_goals),
    'payables', count(*) filter (where direction = 'payable'),
    'paid', count(*) filter (where direction = 'payable' and status = 'paid'),
    'pending', count(*) filter (where direction = 'payable' and status <> 'paid'),
    'unknown_amount', count(*) filter (where direction = 'payable' and amount_cents is null),
    'total_known_cents', coalesce(sum(amount_cents) filter (where direction = 'payable'), 0),
    'paid_known_cents', coalesce(sum(amount_cents) filter (where direction = 'payable' and status = 'paid'), 0),
    'pending_known_cents', coalesce(sum(amount_cents) filter (where direction = 'payable' and status <> 'paid'), 0),
    'receivable_known_cents', coalesce(sum(amount_cents) filter (where direction = 'receivable'), 0)
  ) into v_result
  from public.bills
  where household_id = v_household and source_key like v_prefix || ':bill:%';

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.environments enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.bills enable row level security;
alter table public.bill_payments enable row level security;
alter table public.business_entries enable row level security;
alter table public.profit_goals enable row level security;

create policy environments_select on public.environments for select to authenticated using (public.is_member(household_id));
create policy environments_insert on public.environments for insert to authenticated with check (public.is_member(household_id));
create policy environments_update on public.environments for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

create policy rules_select on public.recurring_rules for select to authenticated using (public.is_member(household_id));
create policy rules_insert on public.recurring_rules for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
create policy rules_update on public.recurring_rules for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy rules_delete on public.recurring_rules for delete to authenticated using (public.is_member(household_id));

create policy bills_select on public.bills for select to authenticated using (public.is_member(household_id));
create policy bills_insert on public.bills for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
create policy bills_update on public.bills for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy bills_delete on public.bills for delete to authenticated using (public.is_member(household_id));

create policy payments_select on public.bill_payments for select to authenticated using (public.is_member(household_id));
create policy payments_insert on public.bill_payments for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
create policy payments_delete on public.bill_payments for delete to authenticated using (public.is_member(household_id));

create policy entries_select on public.business_entries for select to authenticated using (public.is_member(household_id));
create policy entries_insert on public.business_entries for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
create policy entries_update on public.business_entries for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy entries_delete on public.business_entries for delete to authenticated using (public.is_member(household_id));

create policy goals2_select on public.profit_goals for select to authenticated using (public.is_member(household_id));
create policy goals2_insert on public.profit_goals for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
create policy goals2_update on public.profit_goals for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy goals2_delete on public.profit_goals for delete to authenticated using (public.is_member(household_id));

-- ---------------------------------------------------------------------------
-- Permissões por coluna (ninguém move linha para outro casal nem troca a chave de importação)
-- ---------------------------------------------------------------------------
revoke update on public.environments from anon, authenticated;
grant update (name, kind, opening_balance_cents, opening_balance_on, archived, sort) on public.environments to authenticated;
revoke delete on public.environments from anon, authenticated;

revoke update on public.recurring_rules from anon, authenticated;
grant update (environment_id, description, category_id, amount_cents, day_of_month, active, notes) on public.recurring_rules to authenticated;

revoke update on public.bills from anon, authenticated;
grant update (environment_id, direction, description, category_id, amount_cents, reference_month, due_date, status,
              installment_number, installment_total, notes) on public.bills to authenticated;

revoke update on public.bill_payments from anon, authenticated;

revoke update on public.business_entries from anon, authenticated;
grant update (environment_id, entry_date, type, source, is_recurring, amount_cents, notes) on public.business_entries to authenticated;

revoke update on public.profit_goals from anon, authenticated;
grant update (environment_id, starts_on, ends_on, daily_min_cents, daily_ideal_cents, objective) on public.profit_goals to authenticated;

revoke execute on function public.admin_import(text, jsonb) from public, anon, authenticated;
revoke execute on function public.create_default_environment() from public, anon, authenticated;
revoke execute on function public.bill_payments_sync_status() from public, anon, authenticated;
revoke execute on function public.check_row_refs() from public, anon, authenticated;
revoke execute on function public.bills_touch() from public, anon, authenticated;
revoke execute on function public.bill_payments_before_insert() from public, anon, authenticated;
revoke execute on function public.register_payment(uuid, bigint, date, text) from public, anon;
revoke execute on function public.generate_recurring_bills(date) from public, anon;
grant execute on function public.register_payment(uuid, bigint, date, text) to authenticated;
grant execute on function public.generate_recurring_bills(date) to authenticated;
