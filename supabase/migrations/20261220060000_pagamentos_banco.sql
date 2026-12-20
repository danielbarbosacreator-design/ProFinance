-- Pagamentos vistos no banco: liga uma movimentação do banco a uma conta do app.
-- A pessoa confirma (data e valor vêm do banco, nada inventado) ou descarta a sugestão.

alter table public.bill_payments
  add column if not exists bank_tx_id uuid references public.bank_transactions (id) on delete set null;
create unique index if not exists bill_payments_bank_tx_uniq on public.bill_payments (bank_tx_id) where bank_tx_id is not null;

create table if not exists public.bank_match_dismissals (
  household_id uuid not null references public.households (id) on delete cascade,
  bill_id uuid not null references public.bills (id) on delete cascade,
  bank_tx_id uuid not null references public.bank_transactions (id) on delete cascade,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (bill_id, bank_tx_id)
);
alter table public.bank_match_dismissals enable row level security;
create policy dismissals_select on public.bank_match_dismissals for select to authenticated using (public.is_member(household_id));
create policy dismissals_insert on public.bank_match_dismissals for insert to authenticated
  with check (public.is_member(household_id) and created_by = (select auth.uid()));
revoke all on public.bank_match_dismissals from anon, authenticated;
grant select, insert on public.bank_match_dismissals to authenticated;

-- Confirma: conta paga (ou entrada recebida) com a data e o valor da movimentação do banco.
create or replace function public.confirm_bank_payment(p_bill uuid, p_tx uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bill public.bills%rowtype;
  v_tx public.bank_transactions%rowtype;
  v_paid bigint;
  v_amount bigint;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into v_bill from public.bills where id = p_bill;          -- RLS: só do próprio espaço
  select * into v_tx from public.bank_transactions where id = p_tx;  -- RLS: só do próprio espaço
  if v_bill.id is null or v_tx.id is null or v_bill.household_id <> v_tx.household_id then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_bill.status <> 'open' then
    raise exception 'bill_not_open' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bill_payments where bank_tx_id = p_tx) then
    raise exception 'tx_already_used' using errcode = 'P0001';
  end if;

  if v_bill.amount_cents is null then
    update public.bills set amount_cents = v_tx.amount_cents where id = p_bill;
    v_bill.amount_cents := v_tx.amount_cents;
  end if;
  select coalesce(sum(amount_cents), 0) into v_paid from public.bill_payments where bill_id = p_bill;
  v_amount := least(v_tx.amount_cents, v_bill.amount_cents - v_paid);
  if v_amount <= 0 then
    raise exception 'nothing_to_pay' using errcode = 'P0001';
  end if;

  insert into public.bill_payments (bill_id, household_id, amount_cents, paid_on, note, created_by, bank_tx_id)
  values (p_bill, v_bill.household_id, v_amount, v_tx.occurred_on, left('Visto no banco: ' || v_tx.description, 200), auth.uid(), p_tx)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.confirm_bank_payment(uuid, uuid) from public, anon;
grant execute on function public.confirm_bank_payment(uuid, uuid) to authenticated;
