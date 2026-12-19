-- ProFinance — schema inicial
-- Regra central: cada casal (household) só enxerga os próprios dados (RLS),
-- e um gasto "privado" só é visível para quem pagou ou lançou.
-- Valores monetários sempre em centavos (bigint). Nunca usar float para dinheiro.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.split_mode as enum ('equal', 'proportional', 'custom', 'individual');
create type public.member_role as enum ('owner', 'partner');
create type public.account_kind as enum ('checking', 'savings', 'cash', 'investment', 'other');
create type public.transaction_kind as enum ('expense', 'income');
create type public.visibility as enum ('shared', 'private');

-- ---------------------------------------------------------------------------
-- Perfis (1:1 com auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Casal
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  default_split public.split_mode not null default 'equal'
    check (default_split <> 'individual'),
  currency char(3) not null default 'BRL',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.member_role not null,
  -- fatia na divisão personalizada, em pontos-base (6000 = 60%)
  custom_share_bp integer check (custom_share_bp between 0 and 10000),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  -- MVP: cada pessoa participa de um único casal
  unique (user_id)
);

create index household_members_household_idx on public.household_members (household_id);

-- Renda mensal (usada na divisão proporcional). Só o próprio dono lê e edita;
-- o parceiro vê apenas a proporção resultante nas divisões.
create table public.member_incomes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  monthly_income_cents bigint not null check (monthly_income_cents >= 0),
  updated_at timestamptz not null default now()
);

-- Um casal tem no máximo 2 pessoas
create or replace function public.enforce_couple_size()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.household_members where household_id = new.household_id) >= 2 then
    raise exception 'household_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger household_members_couple_size
  before insert on public.household_members
  for each row execute function public.enforce_couple_size();

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- 64 caracteres hex a partir de dois UUID v4 (gerador criptográfico do Postgres)
  token text not null unique
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  created_by uuid not null references public.profiles (id),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references public.profiles (id),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index household_invites_household_idx on public.household_invites (household_id);

-- Helper usado pelas policies. security definer evita recursão de RLS.
create or replace function public.is_member(p_household uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members
    where household_id = p_household and user_id = (select auth.uid())
  );
$$;

create or replace function public.current_household()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id from public.household_members where user_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Contas, cartões, categorias
-- ---------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid references public.profiles (id), -- null = conta conjunta
  name text not null check (char_length(name) between 1 and 60),
  kind public.account_kind not null default 'checking',
  opening_balance_cents bigint not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid references public.profiles (id), -- null = cartão do casal
  name text not null check (char_length(name) between 1 and 60),
  closing_day smallint not null check (closing_day between 1 and 31),
  due_day smallint not null check (due_day between 1 and 31),
  limit_cents bigint check (limit_cents >= 0),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete cascade, -- null = padrão do app
  name text not null check (char_length(name) between 1 and 40),
  kind public.transaction_kind not null default 'expense',
  icon text,
  created_at timestamptz not null default now()
);

insert into public.categories (household_id, name, kind, icon) values
  (null, 'Moradia', 'expense', 'home'),
  (null, 'Mercado', 'expense', 'cart'),
  (null, 'Restaurantes', 'expense', 'utensils'),
  (null, 'Transporte', 'expense', 'car'),
  (null, 'Saúde', 'expense', 'heart'),
  (null, 'Educação', 'expense', 'book'),
  (null, 'Lazer', 'expense', 'sparkles'),
  (null, 'Assinaturas', 'expense', 'repeat'),
  (null, 'Pets', 'expense', 'paw'),
  (null, 'Presentes', 'expense', 'gift'),
  (null, 'Outros', 'expense', 'dots'),
  (null, 'Salário', 'income', 'wallet'),
  (null, 'Renda extra', 'income', 'plus');

-- ---------------------------------------------------------------------------
-- Lançamentos e divisão
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind public.transaction_kind not null default 'expense',
  amount_cents bigint not null check (amount_cents > 0),
  description text not null check (char_length(description) between 1 and 120),
  category_id uuid references public.categories (id) on delete set null,
  account_id uuid references public.accounts (id) on delete set null,
  card_id uuid references public.credit_cards (id) on delete set null,
  occurred_on date not null default current_date,
  -- mês da fatura (1º dia do mês) quando lançado no cartão
  card_invoice_month date,
  installment_group uuid,
  installment_number smallint check (installment_number >= 1),
  installment_total smallint check (installment_total >= 1),
  paid_by uuid not null references public.profiles (id),
  created_by uuid not null references public.profiles (id),
  visibility public.visibility not null default 'shared',
  split_mode public.split_mode not null default 'equal',
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (account_id is null or card_id is null),
  check (visibility = 'shared' or split_mode = 'individual'),
  check (kind = 'expense' or split_mode = 'individual')
);

create index transactions_household_date_idx on public.transactions (household_id, occurred_on desc);

-- Categoria, conta e cartão precisam ser do mesmo casal; updated_at automático
create or replace function public.transactions_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and (c.household_id is null or c.household_id = new.household_id)
  ) then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;
  if new.account_id is not null and not exists (
    select 1 from public.accounts a where a.id = new.account_id and a.household_id = new.household_id
  ) then
    raise exception 'invalid_account' using errcode = 'P0001';
  end if;
  if new.card_id is not null and not exists (
    select 1 from public.credit_cards c where c.id = new.card_id and c.household_id = new.household_id
  ) then
    raise exception 'invalid_card' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger transactions_before_write
  before insert or update on public.transactions
  for each row execute function public.transactions_before_write();

create table public.transaction_splits (
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  share_cents bigint not null check (share_cents >= 0),
  primary key (transaction_id, user_id)
);

create index transaction_splits_household_idx on public.transaction_splits (household_id);

-- Acertos de contas ("quem deve quanto" pago de um para o outro)
create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  from_user uuid not null references public.profiles (id),
  to_user uuid not null references public.profiles (id),
  amount_cents bigint not null check (amount_cents > 0),
  settled_on date not null default current_date,
  note text check (char_length(note) <= 200),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);

-- ---------------------------------------------------------------------------
-- Metas e orçamentos
-- ---------------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  target_cents bigint not null check (target_cents > 0),
  target_date date,
  archived boolean not null default false,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  amount_cents bigint not null check (amount_cents <> 0), -- negativo = retirada
  contributed_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  limit_cents bigint not null check (limit_cents > 0),
  unique (household_id, category_id, month)
);

-- ---------------------------------------------------------------------------
-- Funções de negócio (RPC)
-- ---------------------------------------------------------------------------

-- Cria o casal e coloca quem criou como owner, de forma atômica.
create or replace function public.create_household(p_name text, p_monthly_income_cents bigint default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_household uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_members where user_id = v_user) then
    raise exception 'already_in_household' using errcode = 'P0001';
  end if;

  insert into public.households (name, created_by)
  values (trim(p_name), v_user)
  returning id into v_household;

  insert into public.household_members (household_id, user_id, role)
  values (v_household, v_user, 'owner');

  if p_monthly_income_cents is not null then
    insert into public.member_incomes (user_id, monthly_income_cents)
    values (v_user, p_monthly_income_cents)
    on conflict (user_id) do update set monthly_income_cents = excluded.monthly_income_cents, updated_at = now();
  end if;

  return v_household;
end;
$$;

-- Gera (ou reaproveita) um convite válido para o parceiro.
create or replace function public.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_household uuid;
  v_token text;
begin
  select household_id into v_household from public.household_members where user_id = v_user;
  if v_household is null then
    raise exception 'no_household' using errcode = 'P0001';
  end if;
  if (select count(*) from public.household_members where household_id = v_household) >= 2 then
    raise exception 'household_full' using errcode = 'P0001';
  end if;

  select token into v_token
  from public.household_invites
  where household_id = v_household and accepted_at is null and expires_at > now()
  order by created_at desc
  limit 1;

  if v_token is null then
    insert into public.household_invites (household_id, created_by)
    values (v_household, v_user)
    returning token into v_token;
  end if;

  return v_token;
end;
$$;

-- Mostra o nome do casal na tela do convite, sem expor mais nada.
create or replace function public.peek_invite(p_token text)
returns table (household_name text, valid boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select h.name,
         (i.accepted_at is null and i.expires_at > now()
          and (select count(*) from public.household_members m where m.household_id = h.id) < 2)
  from public.household_invites i
  join public.households h on h.id = i.household_id
  where i.token = p_token;
$$;

create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_invite public.household_invites%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_invite from public.household_invites where token = p_token for update;

  if not found or v_invite.accepted_at is not null or v_invite.expires_at <= now() then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.household_members where user_id = v_user) then
    raise exception 'already_in_household' using errcode = 'P0001';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_invite.household_id, v_user, 'partner');

  update public.household_invites
  set accepted_by = v_user, accepted_at = now()
  where id = v_invite.id;

  return v_invite.household_id;
end;
$$;

-- Lança uma despesa/receita e calcula a divisão no banco (fonte da verdade).
-- Centavos que sobram no arredondamento ficam com quem pagou.
create or replace function public.create_transaction(
  p_kind public.transaction_kind,
  p_amount_cents bigint,
  p_description text,
  p_occurred_on date default current_date,
  p_paid_by uuid default null,
  p_visibility public.visibility default 'shared',
  p_split_mode public.split_mode default null,
  p_category_id uuid default null,
  p_account_id uuid default null,
  p_card_id uuid default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_household uuid;
  v_paid_by uuid := coalesce(p_paid_by, (select auth.uid()));
  v_mode public.split_mode;
  v_tx uuid;
  v_member_count int;
  v_weight_total numeric;
  v_allocated bigint := 0;
  r record;
begin
  select household_id into v_household from public.household_members where user_id = v_user;
  if v_household is null then
    raise exception 'no_household' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.household_members where household_id = v_household and user_id = v_paid_by) then
    raise exception 'payer_not_member' using errcode = 'P0001';
  end if;
  -- gasto privado só pode ser lançado por quem pagou
  if p_visibility = 'private' and v_paid_by <> v_user then
    raise exception 'private_must_be_own' using errcode = 'P0001';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.categories where id = p_category_id and (household_id is null or household_id = v_household)
  ) then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;
  if p_account_id is not null and not exists (
    select 1 from public.accounts where id = p_account_id and household_id = v_household
  ) then
    raise exception 'invalid_account' using errcode = 'P0001';
  end if;
  if p_card_id is not null and not exists (
    select 1 from public.credit_cards where id = p_card_id and household_id = v_household
  ) then
    raise exception 'invalid_card' using errcode = 'P0001';
  end if;

  if p_kind = 'income' or p_visibility = 'private' then
    v_mode := 'individual';
  else
    v_mode := coalesce(p_split_mode, (select default_split from public.households where id = v_household));
  end if;

  select count(*) into v_member_count from public.household_members where household_id = v_household;

  -- Sem os dados necessários, cai para divisão igual
  if v_mode = 'proportional' and exists (
    select 1 from public.household_members m
    left join public.member_incomes i on i.user_id = m.user_id
    where m.household_id = v_household and coalesce(i.monthly_income_cents, 0) = 0
  ) then
    v_mode := 'equal';
  end if;
  if v_mode = 'custom' and (
    select coalesce(sum(custom_share_bp), 0) from public.household_members where household_id = v_household
  ) <> 10000 then
    v_mode := 'equal';
  end if;
  if v_member_count < 2 and v_mode <> 'individual' then
    v_mode := 'individual';
  end if;

  insert into public.transactions (
    household_id, kind, amount_cents, description, category_id, account_id, card_id,
    occurred_on, paid_by, created_by, visibility, split_mode, notes
  ) values (
    v_household, p_kind, p_amount_cents, trim(p_description), p_category_id, p_account_id, p_card_id,
    coalesce(p_occurred_on, current_date), v_paid_by, v_user, p_visibility, v_mode, p_notes
  ) returning id into v_tx;

  if p_kind = 'expense' then
    if v_mode = 'individual' then
      insert into public.transaction_splits (transaction_id, household_id, user_id, share_cents)
      values (v_tx, v_household, v_paid_by, p_amount_cents);
    else
      select sum(case v_mode
                   when 'equal' then 1
                   when 'proportional' then i.monthly_income_cents
                   when 'custom' then m.custom_share_bp
                 end)
      into v_weight_total
      from public.household_members m
      left join public.member_incomes i on i.user_id = m.user_id
      where m.household_id = v_household;

      -- Quem não pagou recebe a parte arredondada para baixo; quem pagou fica com o resto.
      for r in
        select m.user_id,
               case v_mode
                 when 'equal' then 1
                 when 'proportional' then i.monthly_income_cents
                 when 'custom' then m.custom_share_bp
               end as weight
        from public.household_members m
        left join public.member_incomes i on i.user_id = m.user_id
        where m.household_id = v_household and m.user_id <> v_paid_by
      loop
        insert into public.transaction_splits (transaction_id, household_id, user_id, share_cents)
        values (v_tx, v_household, r.user_id, floor(p_amount_cents::numeric * r.weight / v_weight_total)::bigint);
        v_allocated := v_allocated + floor(p_amount_cents::numeric * r.weight / v_weight_total)::bigint;
      end loop;

      insert into public.transaction_splits (transaction_id, household_id, user_id, share_cents)
      values (v_tx, v_household, v_paid_by, p_amount_cents - v_allocated);
    end if;
  end if;

  return v_tx;
end;
$$;

-- Saldo do casal: net > 0 significa que a pessoa tem a receber.
-- Considera só despesas compartilhadas + acertos já feitos.
create or replace function public.household_balance()
returns table (user_id uuid, paid_cents bigint, share_cents bigint, settled_out_cents bigint, settled_in_cents bigint, net_cents bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with hh as (select public.current_household() as id),
  members as (
    select m.user_id from public.household_members m, hh where m.household_id = hh.id
  ),
  paid as (
    select t.paid_by as user_id, sum(t.amount_cents) as v
    from public.transactions t, hh
    where t.household_id = hh.id and t.kind = 'expense' and t.visibility = 'shared'
    group by t.paid_by
  ),
  shares as (
    select s.user_id, sum(s.share_cents) as v
    from public.transaction_splits s
    join public.transactions t on t.id = s.transaction_id
    join hh on t.household_id = hh.id
    where t.kind = 'expense' and t.visibility = 'shared'
    group by s.user_id
  ),
  s_out as (
    select st.from_user as user_id, sum(st.amount_cents) as v
    from public.settlements st, hh where st.household_id = hh.id group by st.from_user
  ),
  s_in as (
    select st.to_user as user_id, sum(st.amount_cents) as v
    from public.settlements st, hh where st.household_id = hh.id group by st.to_user
  )
  select m.user_id,
         coalesce(p.v, 0)::bigint,
         coalesce(sh.v, 0)::bigint,
         coalesce(so.v, 0)::bigint,
         coalesce(si.v, 0)::bigint,
         (coalesce(p.v, 0) - coalesce(sh.v, 0) + coalesce(so.v, 0) - coalesce(si.v, 0))::bigint
  from members m
  left join paid p on p.user_id = m.user_id
  left join shares sh on sh.user_id = m.user_id
  left join s_out so on so.user_id = m.user_id
  left join s_in si on si.user_id = m.user_id;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.member_incomes enable row level security;
alter table public.household_invites enable row level security;
alter table public.accounts enable row level security;
alter table public.credit_cards enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_splits enable row level security;
alter table public.settlements enable row level security;
alter table public.goals enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.budgets enable row level security;

-- profiles: a própria pessoa e quem está no mesmo casal
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.household_members m
      where m.user_id = profiles.id and public.is_member(m.household_id)
    )
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- households: criação só via create_household()
create policy households_select on public.households for select to authenticated
  using (public.is_member(id));
create policy households_update on public.households for update to authenticated
  using (public.is_member(id)) with check (public.is_member(id));

-- membros: ver o casal; cada um edita só a própria fatia
create policy members_select on public.household_members for select to authenticated
  using (public.is_member(household_id));
create policy members_update_own on public.household_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- renda: só o dono
create policy incomes_own on public.member_incomes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- convites: membros veem e revogam; criação via create_invite()
create policy invites_select on public.household_invites for select to authenticated
  using (public.is_member(household_id));
create policy invites_delete on public.household_invites for delete to authenticated
  using (public.is_member(household_id));

-- contas e cartões: CRUD pelos membros; dono precisa ser do casal
create policy accounts_all on public.accounts for all to authenticated
  using (public.is_member(household_id))
  with check (
    public.is_member(household_id)
    and (owner_id is null or exists (
      select 1 from public.household_members m where m.household_id = accounts.household_id and m.user_id = accounts.owner_id))
  );
create policy cards_all on public.credit_cards for all to authenticated
  using (public.is_member(household_id))
  with check (
    public.is_member(household_id)
    and (owner_id is null or exists (
      select 1 from public.household_members m where m.household_id = credit_cards.household_id and m.user_id = credit_cards.owner_id))
  );

-- categorias: padrão do app para todos; as do casal só para o casal
create policy categories_select on public.categories for select to authenticated
  using (household_id is null or public.is_member(household_id));
create policy categories_write on public.categories for insert to authenticated
  with check (household_id is not null and public.is_member(household_id));
create policy categories_update on public.categories for update to authenticated
  using (household_id is not null and public.is_member(household_id))
  with check (household_id is not null and public.is_member(household_id));
create policy categories_delete on public.categories for delete to authenticated
  using (household_id is not null and public.is_member(household_id));

-- lançamentos: privados só para quem pagou/lançou; criação via create_transaction()
create policy transactions_select on public.transactions for select to authenticated
  using (
    public.is_member(household_id)
    and (visibility = 'shared' or paid_by = (select auth.uid()) or created_by = (select auth.uid()))
  );
create policy transactions_update on public.transactions for update to authenticated
  using (
    public.is_member(household_id)
    and (visibility = 'shared' or paid_by = (select auth.uid()) or created_by = (select auth.uid()))
  )
  with check (public.is_member(household_id));
create policy transactions_delete on public.transactions for delete to authenticated
  using (
    public.is_member(household_id)
    and (visibility = 'shared' or paid_by = (select auth.uid()) or created_by = (select auth.uid()))
  );

-- divisões: visíveis se o lançamento for visível; escrita só pelo banco
create policy splits_select on public.transaction_splits for select to authenticated
  using (exists (select 1 from public.transactions t where t.id = transaction_splits.transaction_id));

-- acertos
create policy settlements_select on public.settlements for select to authenticated
  using (public.is_member(household_id));
create policy settlements_insert on public.settlements for insert to authenticated
  with check (
    public.is_member(household_id)
    and created_by = (select auth.uid())
    and exists (select 1 from public.household_members m where m.household_id = settlements.household_id and m.user_id = settlements.from_user)
    and exists (select 1 from public.household_members m where m.household_id = settlements.household_id and m.user_id = settlements.to_user)
  );
create policy settlements_delete on public.settlements for delete to authenticated
  using (public.is_member(household_id) and created_by = (select auth.uid()));

-- metas, aportes e orçamentos
create policy goals_select on public.goals for select to authenticated
  using (public.is_member(household_id));
create policy goals_insert on public.goals for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
create policy goals_update on public.goals for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy goals_delete on public.goals for delete to authenticated
  using (public.is_member(household_id));
create policy goal_contributions_select on public.goal_contributions for select to authenticated
  using (public.is_member(household_id));
create policy goal_contributions_insert on public.goal_contributions for insert to authenticated
  with check (
    public.is_member(household_id)
    and user_id = (select auth.uid())
    and exists (select 1 from public.goals g where g.id = goal_contributions.goal_id and g.household_id = goal_contributions.household_id)
  );
create policy goal_contributions_delete on public.goal_contributions for delete to authenticated
  using (public.is_member(household_id) and user_id = (select auth.uid()));
create policy budgets_all on public.budgets for all to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
-- Valor, divisão e quem pagou não mudam por update direto (a divisão ficaria errada).
-- Para corrigir valor: apagar e lançar de novo (até existir update_transaction()).
revoke update on public.transactions from anon, authenticated;
grant update (description, category_id, notes) on public.transactions to authenticated;

-- Só colunas seguras são editáveis (ex.: ninguém troca o household_id da própria linha)
revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;
revoke update on public.households from anon, authenticated;
grant update (name, default_split) on public.households to authenticated;
revoke update on public.household_members from anon, authenticated;
grant update (custom_share_bp) on public.household_members to authenticated;
revoke insert, delete on public.household_members from anon, authenticated;
revoke insert, update on public.household_invites from anon, authenticated;
revoke insert, delete on public.households from anon, authenticated;
revoke update on public.goal_contributions from anon, authenticated;
revoke update on public.settlements from anon, authenticated;

-- Divisões só são escritas por create_transaction()
revoke insert, update, delete on public.transaction_splits from anon, authenticated;

-- Funções: só usuários logados
revoke execute on function public.create_household(text, bigint) from public, anon;
revoke execute on function public.create_invite() from public, anon;
revoke execute on function public.peek_invite(text) from public, anon;
revoke execute on function public.accept_invite(text) from public, anon;
revoke execute on function public.create_transaction(public.transaction_kind, bigint, text, date, uuid, public.visibility, public.split_mode, uuid, uuid, uuid, text) from public, anon;
revoke execute on function public.household_balance() from public, anon;
revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.current_household() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.enforce_couple_size() from public, anon, authenticated;
revoke execute on function public.transactions_before_write() from public, anon, authenticated;

grant execute on function public.create_household(text, bigint) to authenticated;
grant execute on function public.create_invite() to authenticated;
-- o convidado vê o nome do casal antes de entrar (o token é o segredo)
grant execute on function public.peek_invite(text) to anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.create_transaction(public.transaction_kind, bigint, text, date, uuid, public.visibility, public.split_mode, uuid, uuid, uuid, text) to authenticated;
grant execute on function public.household_balance() to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.current_household() to authenticated;
