-- Importação por print, planilha ou extrato.
-- Tudo numa transação só (se algo falhar, nada entra) e com o RLS valendo (security invoker).
-- Cada item tem uma chave de importação: importar de novo não duplica.
-- Item do extrato traz paid_on (a data em que aconteceu): vira conta paga / entrada recebida nessa data.
create or replace function public.import_bills(p_environment uuid, p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid;
  v_item jsonb;
  v_bill uuid;
  v_amount bigint;
  v_paid date;
  v_ins int := 0;
  v_ins_cents bigint := 0;
  v_skip int := 0;
  v_skip_cents bigint := 0;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select e.household_id into v_household from public.environments e where e.id = p_environment and not e.archived;
  if v_household is null or not public.is_member(v_household) then
    raise exception 'invalid_environment' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_import' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'key', '') !~ '^(imp|ofx|csv|ext):.{1,240}$' then
      raise exception 'invalid_key' using errcode = 'P0001';
    end if;
    v_amount := (v_item ->> 'amount_cents')::bigint;
    v_paid := (v_item ->> 'paid_on')::date;
    if v_paid is not null and v_amount is null then
      raise exception 'paid_without_amount' using errcode = 'P0001';
    end if;

    v_bill := null;
    insert into public.bills (
      household_id, environment_id, direction, description, amount_cents, reference_month, due_date,
      status, installment_number, installment_total, notes, source_key, created_by
    ) values (
      v_household, p_environment, (v_item ->> 'direction')::public.bill_direction,
      left(btrim(v_item ->> 'description'), 120), v_amount, (v_item ->> 'reference_month')::date,
      (v_item ->> 'due_date')::date, 'open',
      (v_item ->> 'installment_number')::smallint, (v_item ->> 'installment_total')::smallint,
      left(nullif(btrim(v_item ->> 'notes'), ''), 500), v_item ->> 'key', v_user
    )
    on conflict (household_id, source_key) do nothing
    returning id into v_bill;

    if v_bill is null then
      v_skip := v_skip + 1;
      v_skip_cents := v_skip_cents + coalesce(v_amount, 0);
      continue;
    end if;

    v_ins := v_ins + 1;
    v_ins_cents := v_ins_cents + coalesce(v_amount, 0);
    -- só o extrato marca como pago, e com a data que veio do banco (nunca inventada)
    if v_paid is not null then
      insert into public.bill_payments (bill_id, household_id, amount_cents, paid_on, note, created_by)
      values (v_bill, v_household, v_amount, v_paid, 'Importado do extrato', v_user);
    end if;
  end loop;

  return jsonb_build_object('inserted', v_ins, 'inserted_cents', v_ins_cents, 'skipped', v_skip, 'skipped_cents', v_skip_cents);
end $$;

revoke all on function public.import_bills(uuid, jsonb) from public, anon;
grant execute on function public.import_bills(uuid, jsonb) to authenticated;
