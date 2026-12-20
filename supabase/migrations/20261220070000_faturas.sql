-- Fatura de cartão lançada à mão: banco e de quem é o cartão.
-- Fatura que repete todo mês nasce sem valor ("a informar"): o valor muda e não é inventado.
alter table public.bills
  add column if not exists card_bank text check (char_length(card_bank) between 1 and 40),
  add column if not exists card_owner uuid references public.profiles (id) on delete set null;
alter table public.recurring_rules
  add column if not exists card_bank text check (char_length(card_bank) between 1 and 40),
  add column if not exists card_owner uuid references public.profiles (id) on delete set null;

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
    reference_month, due_date, recurring_rule_id, source_key, created_by, card_bank, card_owner
  )
  select r.household_id, r.environment_id, r.direction, r.description, r.category_id, r.amount_cents,
         v_month,
         case when r.day_of_month is null then null
              else make_date(extract(year from v_month)::int, extract(month from v_month)::int, least(r.day_of_month, v_last)) end,
         r.id,
         'rule:' || r.id || ':' || to_char(v_month, 'YYYY-MM'),
         (select auth.uid()),
         r.card_bank, r.card_owner
  from public.recurring_rules r
  where r.household_id = v_household
    and r.active
    and r.frequency = 'monthly'
    -- valor fixo, ou fatura de cartão (nasce sem valor para preencher)
    and (r.amount_cents is not null or r.card_bank is not null)
    and date_trunc('month', r.starts_on) <= v_month
    and not exists (
      select 1 from public.bills b where b.recurring_rule_id = r.id and b.reference_month = v_month
    )
  on conflict (household_id, source_key) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
