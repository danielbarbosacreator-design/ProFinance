-- Testes: ambientes, contas, pagamentos parciais, recorrências, negócio e importação.
-- Roda depois de rls_test.sql (usa as mesmas pessoas fictícias). Dados 100% fictícios.
\set ON_ERROR_STOP on

create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
$$;
create or replace function pg_temp.expect_error(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'esperava erro "%" em: %', p_msg, p_sql;
exception when others then
  if position(p_msg in sqlerrm) = 0 then
    raise exception 'erro diferente do esperado em %: % (esperava %)', p_sql, sqlerrm, p_msg;
  end if;
end;
$$;

create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated;
insert into ctx
select 'h1', household_id::text from public.household_members where user_id = '00000000-0000-0000-0000-00000000000a';
insert into ctx
select 'h2', household_id::text from public.household_members where user_id = '00000000-0000-0000-0000-00000000000c';

set role authenticated;

-- 1. todo casal nasce com o ambiente "Pessoal e familiar"
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin assert (select count(*) from public.environments where name = 'Pessoal e familiar') = 1, 'ambiente padrão não criado'; end $$;
insert into ctx select 'env_a', id::text from public.environments where name = 'Pessoal e familiar';
insert into public.environments (household_id, name, kind) values ((select v::uuid from ctx where k = 'h1'), 'Empresa X', 'business');
insert into ctx select 'env_biz', id::text from public.environments where name = 'Empresa X';

-- 2. pagamento parcial, quitação e desfazer
insert into public.bills (household_id, environment_id, description, amount_cents, reference_month, due_date, created_by)
values ((select v::uuid from ctx where k = 'h1'), (select v::uuid from ctx where k = 'env_a'), 'Conta de luz', 10000, '2026-12-01', '2026-12-10', '00000000-0000-0000-0000-00000000000a');
insert into ctx select 'bill', id::text from public.bills where description = 'Conta de luz';

select public.register_payment((select v::uuid from ctx where k = 'bill'), 4000, '2026-12-05');
do $$ begin assert (select status from public.bills where id = (select v::uuid from ctx where k = 'bill')) = 'open', 'parcial não pode quitar'; end $$;
insert into ctx select 'pay2', public.register_payment((select v::uuid from ctx where k = 'bill'), 6000, '2026-12-08')::text;
do $$ begin assert (select status from public.bills where id = (select v::uuid from ctx where k = 'bill')) = 'paid', 'deveria estar paga'; end $$;
delete from public.bill_payments where id = (select v::uuid from ctx where k = 'pay2');
do $$ begin assert (select status from public.bills where id = (select v::uuid from ctx where k = 'bill')) = 'open', 'desfazer deveria reabrir'; end $$;

-- 3. conta "a informar": o valor pago vira o valor da conta
insert into public.bills (household_id, environment_id, description, reference_month, created_by)
values ((select v::uuid from ctx where k = 'h1'), (select v::uuid from ctx where k = 'env_a'), 'Sem valor', '2026-12-01', '00000000-0000-0000-0000-00000000000a');
select public.register_payment((select id from public.bills where description = 'Sem valor'), 5000);
do $$ begin
  assert (select amount_cents from public.bills where description = 'Sem valor') = 5000, 'valor não foi preenchido';
  assert (select status from public.bills where description = 'Sem valor') = 'paid', 'deveria estar paga';
end $$;

-- 4. parceiro do mesmo casal pode editar; ninguém troca o casal da linha
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update public.bills set status = 'renegotiating', notes = 'ligar no banco' where id = (select v::uuid from ctx where k = 'bill');
do $$ begin assert (select status from public.bills where id = (select v::uuid from ctx where k = 'bill')) = 'renegotiating', 'bruno não editou'; end $$;
select pg_temp.expect_error($q$ update public.bills set household_id = (select v::uuid from ctx where k = 'h2') $q$, 'permission denied');
select pg_temp.expect_error($q$ update public.bills set source_key = 'x' $q$, 'permission denied');

-- 5. isolamento entre casais
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select count(*) from public.bills) = 0, 'carla viu contas de outro casal';
  assert (select count(*) from public.environments) = 1, 'carla viu ambientes de outro casal';
  assert (select count(*) from public.bill_payments) = 0, 'carla viu pagamentos de outro casal';
end $$;
select pg_temp.expect_error($q$ select public.register_payment((select v::uuid from ctx where k = 'bill'), 100) $q$, 'invalid_bill');
select pg_temp.expect_error($q$ insert into public.bills (household_id, environment_id, description, reference_month, created_by) values ((select v::uuid from ctx where k = 'h2'), (select v::uuid from ctx where k = 'env_a'), 'x', '2026-12-01', '00000000-0000-0000-0000-00000000000c') $q$, 'invalid_environment');
select pg_temp.expect_error($q$ insert into public.bills (household_id, environment_id, description, reference_month, created_by) values ((select v::uuid from ctx where k = 'h1'), (select v::uuid from ctx where k = 'env_a'), 'x', '2026-12-01', '00000000-0000-0000-0000-00000000000c') $q$, 'invalid_environment');
select pg_temp.expect_error($q$ insert into public.business_entries (household_id, environment_id, type, amount_cents, created_by) values ((select v::uuid from ctx where k = 'h1'), (select v::uuid from ctx where k = 'env_biz'), 'revenue', 100, '00000000-0000-0000-0000-00000000000c') $q$, 'invalid_environment');

-- 6. recorrência: dia 31 em fevereiro vira dia 28; gerar de novo não duplica
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.recurring_rules (household_id, environment_id, direction, description, amount_cents, day_of_month, starts_on, created_by)
values ((select v::uuid from ctx where k = 'h1'), (select v::uuid from ctx where k = 'env_a'), 'receivable', 'Salário', 650000, 31, '2027-01-01', '00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert public.generate_recurring_bills('2026-12-01') = 0, 'não deveria gerar antes do início';
  assert public.generate_recurring_bills('2027-02-15') = 1, 'deveria gerar 1';
  assert public.generate_recurring_bills('2027-02-01') = 0, 'gerou duplicado';
  assert (select due_date from public.bills where description = 'Salário') = '2027-02-28', 'dia 31 em fevereiro';
end $$;
-- o parceiro também pode gerar (a conta fica em nome de quem gerou)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert public.generate_recurring_bills('2027-03-01') = 1, 'parceiro não conseguiu gerar'; end $$;

-- 7. lançamentos de negócio
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.business_entries (household_id, environment_id, entry_date, type, source, amount_cents, created_by)
values ((select v::uuid from ctx where k = 'h1'), (select v::uuid from ctx where k = 'env_biz'), '2026-12-19', 'revenue', 'Vendas', 90000, '00000000-0000-0000-0000-00000000000a');
do $$ begin assert (select count(*) from public.business_entries) = 1, 'lançamento de negócio falhou'; end $$;

-- 8. importação administrativa não está disponível para usuários do app
select pg_temp.expect_error($q$ select public.admin_import('eve@teste.dev', '{}'::jsonb) $q$, 'permission denied');

reset role;

-- 9. importação: cria tudo para quem ainda não tem casal, valida totais e não duplica
create temp table imp as select $json${
  "source_prefix": "teste-import",
  "display_name": "Eve Teste",
  "household_name": "Eve",
  "environments": [
    {"key": "casa", "name": "Pessoal e familiar", "kind": "personal"},
    {"key": "loja", "name": "Loja", "kind": "business", "sort": 1}
  ],
  "recurring": [
    {"key": "salario", "env": "casa", "direction": "receivable", "description": "Salário", "amount_cents": 300000, "day_of_month": 5, "starts_on": "2026-12-01"},
    {"key": "vendas", "env": "loja", "direction": "receivable", "description": "Vendas", "amount_cents": null, "frequency": "daily", "starts_on": "2026-12-01"}
  ],
  "bills": [
    {"key": "a", "env": "casa", "direction": "payable", "description": "Aluguel", "amount_cents": 150000, "reference_month": "2026-12-01", "due_date": "2026-12-10", "status": "paid"},
    {"key": "b", "env": "casa", "direction": "payable", "description": "Cartão", "amount_cents": null, "reference_month": "2026-12-01", "due_date": "2026-12-15", "status": "renegotiating"},
    {"key": "c", "env": "casa", "direction": "payable", "description": "Móveis", "amount_cents": 25001, "reference_month": "2026-12-01", "due_date": null, "status": "open", "installment_number": 3, "installment_total": 10, "notes": "Parcela 3/10, 1 antes"},
    {"key": "s", "env": "casa", "direction": "receivable", "description": "Salário", "amount_cents": 300000, "reference_month": "2026-12-01", "due_date": "2026-12-05", "status": "open", "rule": "salario"}
  ],
  "goals": [{"key": "g", "starts_on": "2026-12-19", "ends_on": "2026-12-31", "daily_min_cents": 10000, "daily_ideal_cents": 20000, "objective": "Teste"}]
}$json$::jsonb as payload;

do $$
declare r jsonb;
begin
  r := public.admin_import('EVE@teste.dev', (select payload from imp));
  assert (r -> 'inserted' ->> 'bills')::int = 4, 'deveria inserir 4 contas: ' || r::text;
  assert (r ->> 'payables')::int = 3 and (r ->> 'paid')::int = 1 and (r ->> 'pending')::int = 2, 'contagem errada: ' || r::text;
  assert (r ->> 'unknown_amount')::int = 1, 'a informar errado';
  assert (r ->> 'total_known_cents')::bigint = 175001 and (r ->> 'pending_known_cents')::bigint = 25001, 'totais errados: ' || r::text;
  assert (r ->> 'receivable_known_cents')::bigint = 300000, 'receita prevista errada';
end $$;

-- a pessoa mexe no app (marca como paga) e a importação roda de novo
update public.bills set status = 'paid' where source_key = 'teste-import:bill:c';
do $$
declare r jsonb;
begin
  r := public.admin_import('eve@teste.dev', (select payload from imp));
  assert (r -> 'inserted' ->> 'bills')::int = 0 and (r -> 'inserted' ->> 'recurring')::int = 0 and (r -> 'inserted' ->> 'goals')::int = 0, 'importação duplicou: ' || r::text;
  assert (select status from public.bills where source_key = 'teste-import:bill:c') = 'paid', 'importação sobrescreveu alteração';
  assert (select notes from public.bills where source_key = 'teste-import:bill:c') = 'Parcela 3/10, 1 antes', 'observação alterada';
  assert (select count(*) from public.environments e join public.household_members m on m.household_id = e.household_id
          where m.user_id = '00000000-0000-0000-0000-00000000000e') = 2, 'ambientes duplicados';
end $$;

-- a receita importada fica ligada à recorrência: gerar o mês não cria outra
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin
  assert public.generate_recurring_bills('2026-12-01') = 0, 'duplicou a receita importada';
  assert public.generate_recurring_bills('2027-01-01') = 1, 'deveria gerar janeiro';
  assert (select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000e') = 'Eve Teste', 'nome não atualizado';
end $$;
reset role;

\echo 'OK: testes de contas, ambientes e importação passaram'
