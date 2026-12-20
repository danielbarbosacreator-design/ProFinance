-- Testes de regra de negócio e isolamento (RLS).
-- Rodar com: npm run test:db   (sobe um Postgres temporário, aplica stub + migrações + este arquivo)
\set ON_ERROR_STOP on

-- Pessoas: ana + bruno (casal 1), carla + diego (casal 2), eve (sem casal)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@teste.dev'),
  ('00000000-0000-0000-0000-00000000000b', 'bruno@teste.dev'),
  ('00000000-0000-0000-0000-00000000000c', 'carla@teste.dev'),
  ('00000000-0000-0000-0000-00000000000d', 'diego@teste.dev'),
  ('00000000-0000-0000-0000-00000000000e', 'eve@teste.dev');

create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated, anon;

create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
$$;

-- helper: espera um erro contendo o texto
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

-- 1. perfis criados pelo trigger
do $$ begin assert (select count(*) from public.profiles) = 5, 'perfis não criados'; end $$;

set role authenticated;

-- 2. ana cria o casal e convida bruno
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into ctx values ('h1', public.create_household('Ana & Bruno', 600000)::text);
insert into ctx values ('t1', public.create_invite());
do $$ begin assert (select public.create_invite()) = (select v from ctx where k = 't1'), 'convite deveria ser reaproveitado'; end $$;
select pg_temp.expect_error($q$ select public.create_household('Outro', null) $q$, 'already_in_household');

-- convidado vê o nome antes de entrar (anon)
reset role; set role anon;
select pg_temp.as_user(null);
do $$ begin
  assert (select household_name from public.peek_invite((select v from ctx where k = 't1'))) = 'Ana & Bruno', 'peek_invite falhou';
  assert (select count(*) from public.households) = 0, 'anon não pode ver casais';
end $$;
reset role; set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.accept_invite((select v from ctx where k = 't1'));
do $$ begin assert (select count(*) from public.household_members) = 2, 'bruno deveria ver 2 membros'; end $$;

-- convite usado não serve de novo; casal cheio não gera convite
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($q$ select public.accept_invite((select v from ctx where k = 't1')) $q$, 'invalid_invite');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($q$ select public.create_invite() $q$, 'household_full');

-- 3. casal 2
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into ctx values ('h2', public.create_household('Carla & Diego')::text);
insert into ctx values ('t2', public.create_invite());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select public.accept_invite((select v from ctx where k = 't2'));

-- 4. renda é privada: cada um vê e edita só a própria; ninguém troca de casal por update
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.member_incomes (user_id, monthly_income_cents) values ('00000000-0000-0000-0000-00000000000b', 400000);
update public.member_incomes set monthly_income_cents = 1 where user_id = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  assert (select count(*) from public.member_incomes) = 1, 'bruno não pode ver a renda da ana';
end $$;
select pg_temp.expect_error($q$ insert into public.member_incomes (user_id, monthly_income_cents) values ('00000000-0000-0000-0000-00000000000a', 1) $q$, 'row-level security');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select monthly_income_cents from public.member_incomes) = 600000, 'renda da ana foi alterada';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($q$ update public.household_members set household_id = (select v::uuid from ctx where k = 'h2') where user_id = '00000000-0000-0000-0000-00000000000b' $q$, 'permission denied');

-- 5. divisão igual com centavo ímpar: quem pagou fica com o resto
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into ctx values ('tx_eq', public.create_transaction('expense', 10001, 'Mercado', current_date, null, 'shared', 'equal')::text);
do $$ begin
  assert (select share_cents from public.transaction_splits where transaction_id = (select v::uuid from ctx where k = 'tx_eq') and user_id = '00000000-0000-0000-0000-00000000000b') = 5000, 'parte do bruno errada';
  assert (select share_cents from public.transaction_splits where transaction_id = (select v::uuid from ctx where k = 'tx_eq') and user_id = '00000000-0000-0000-0000-00000000000a') = 5001, 'parte da ana errada';
end $$;

-- 6. divisão proporcional à renda (60/40)
insert into ctx values ('tx_prop', public.create_transaction('expense', 1000, 'Luz', current_date, null, 'shared', 'proportional')::text);
do $$ begin
  assert (select share_cents from public.transaction_splits where transaction_id = (select v::uuid from ctx where k = 'tx_prop') and user_id = '00000000-0000-0000-0000-00000000000b') = 400, 'proporcional errado';
end $$;

-- 7. gasto privado do bruno: ana não vê
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into ctx values ('tx_priv', public.create_transaction('expense', 5000, 'Presente surpresa', current_date, null, 'private')::text);
select pg_temp.expect_error($q$ select public.create_transaction('expense', 100, 'x', current_date, '00000000-0000-0000-0000-00000000000a', 'private') $q$, 'private_must_be_own');
do $$ begin assert (select count(*) from public.transactions) = 3, 'bruno deveria ver 3 lançamentos'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.transactions) = 2, 'ana não pode ver o gasto privado do bruno';
  assert (select count(*) from public.transaction_splits where transaction_id = (select v::uuid from ctx where k = 'tx_priv')) = 0, 'divisão do privado vazou';
end $$;

-- 8. saldo: ana pagou 11001, parte dela 5601 -> tem 5400 a receber
do $$ begin
  assert (select net_cents from public.household_balance() where user_id = '00000000-0000-0000-0000-00000000000a') = 5400, 'saldo da ana errado';
  assert (select net_cents from public.household_balance() where user_id = '00000000-0000-0000-0000-00000000000b') = -5400, 'saldo do bruno errado';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.settlements (household_id, from_user, to_user, amount_cents, created_by)
values ((select v::uuid from ctx where k = 'h1'), '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 5400, '00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select sum(abs(net_cents)) from public.household_balance()) = 0, 'acerto não zerou o saldo';
end $$;

-- 9. isolamento entre casais
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select count(*) from public.transactions) = 0, 'carla viu lançamentos do outro casal';
  assert (select count(*) from public.households) = 1, 'carla viu outro casal';
  assert (select count(*) from public.profiles) = 2, 'carla viu perfis de fora';
  assert (select count(*) from public.transaction_splits) = 0, 'carla viu divisões de fora';
end $$;
select pg_temp.expect_error($q$ select public.create_transaction('expense', 100, 'x', current_date, '00000000-0000-0000-0000-00000000000a') $q$, 'payer_not_member');
select pg_temp.expect_error($q$ insert into public.settlements (household_id, from_user, to_user, amount_cents, created_by) values ((select v::uuid from ctx where k = 'h1'), '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 1, '00000000-0000-0000-0000-00000000000c') $q$, 'row-level security');
update public.transactions set description = 'hack' where id = (select v::uuid from ctx where k = 'tx_eq');

-- 10. escrita direta bloqueada; valor não muda por update
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin assert (select description from public.transactions where id = (select v::uuid from ctx where k = 'tx_eq')) = 'Mercado', 'carla editou lançamento de outro casal'; end $$;
select pg_temp.expect_error($q$ insert into public.transactions (household_id, amount_cents, description, paid_by, created_by) values ((select v::uuid from ctx where k = 'h1'), 1, 'x', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a') $q$, 'row-level security');
select pg_temp.expect_error($q$ insert into public.transaction_splits values ((select v::uuid from ctx where k = 'tx_eq'), (select v::uuid from ctx where k = 'h1'), '00000000-0000-0000-0000-00000000000a', 1) $q$, 'permission denied');
select pg_temp.expect_error($q$ update public.transactions set amount_cents = 1 where id = (select v::uuid from ctx where k = 'tx_eq') $q$, 'permission denied');
update public.transactions set description = 'Mercado do mês' where id = (select v::uuid from ctx where k = 'tx_eq');
do $$ begin assert (select description from public.transactions where id = (select v::uuid from ctx where k = 'tx_eq')) = 'Mercado do mês', 'edição de descrição falhou'; end $$;

-- 11. categoria de outro casal não pode ser usada
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.categories (household_id, name) values ((select v::uuid from ctx where k = 'h2'), 'Só do casal 2');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($q$ select public.create_transaction('expense', 100, 'x', current_date, null, 'shared', 'equal', (select id from public.categories where name = 'Só do casal 2')) $q$, 'invalid_category');

reset role;
\echo 'OK: todos os testes de banco passaram'

-- avatar: só um caminho dentro da própria pasta
do $$
declare uid uuid;
begin
  select id into uid from public.profiles limit 1;
  begin
    update public.profiles set avatar_path = '00000000-0000-0000-0000-000000000000/11111111-1111-1111-1111-111111111111.webp' where id = uid;
    raise exception 'FALHOU: avatar de outra pasta foi aceito';
  exception when check_violation then null;
  end;
  update public.profiles set avatar_path = uid::text || '/11111111-1111-1111-1111-111111111111.webp' where id = uid;
  update public.profiles set avatar_path = null where id = uid;
  begin
    update public.profiles set avatar_path = 'https://exemplo.com/x.webp' where id = uid;
    raise exception 'FALHOU: url livre aceita como avatar';
  exception when check_violation then null;
  end;
end $$;

-- lembretes: cada um vê só as próprias assinaturas; chave privada nunca sai
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select public.save_push_subscription('https://push.exemplo.com/a-' || repeat('x', 20), repeat('p', 60), repeat('a', 20), 'teste');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.push_subscriptions) = 0, 'FALHOU: viu assinatura de outra pessoa'; end $$;
select pg_temp.expect_error($q$ select * from private.push_config $q$, 'permission denied');
select pg_temp.expect_error($q$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-00000000000c', 'https://x.com/1', repeat('p', 60), repeat('a', 20)) $q$, 'permission denied');
-- mesmo aparelho, outra conta: a assinatura passa a ser de quem entrou por último
select public.save_push_subscription('https://push.exemplo.com/a-' || repeat('x', 20), repeat('p', 60), repeat('a', 20), 'teste');
do $$ begin assert (select count(*) from public.push_subscriptions) = 1, 'FALHOU: assinatura não trocou de dono'; end $$;
reset role; set role anon;
select pg_temp.expect_error($q$ select public.push_public_key() $q$, 'permission denied');
reset role;
do $$ begin assert (select count(*) from public.push_subscriptions) = 1, 'FALHOU: assinatura duplicada'; end $$;
\echo 'OK: lembretes isolados por pessoa'

-- bancos: o espaço vê as contas e compras dos dois; outro espaço não vê nem mexe
reset role;
insert into public.bank_accounts (household_id, owner_id, pluggy_account_id, item_id, institution, kind, name, balance_cents)
select m.household_id, m.user_id, 'acc-teste-a', 'item-a', 'Banco Teste', 'bank', 'Conta', 1204
from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.bank_transactions (household_id, owner_id, account_id, pluggy_tx_id, occurred_on, description, amount_cents, direction)
select a.household_id, a.owner_id, a.id, 'tx-teste-a', current_date, 'Fruver', 4200, 'out' from public.bank_accounts a where a.pluggy_account_id = 'acc-teste-a';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$ begin assert (select count(*) from public.bank_accounts) = 1, 'FALHOU: dono não vê a conta'; end $$;
do $$ begin assert (select count(*) from public.bank_transactions) = 1, 'FALHOU: dono não vê a compra'; end $$;
select pg_temp.expect_error($q$ update public.bank_transactions set amount_cents = 0 $q$, 'permission denied');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.bank_accounts) = 0, 'FALHOU: outro espaço viu a conta'; end $$;
do $$ begin assert (select count(*) from public.bank_transactions) = 0, 'FALHOU: outro espaço viu a compra'; end $$;
update public.bank_accounts set balance_cents = 0;
delete from public.bank_accounts;
reset role;
do $$ begin assert (select balance_cents from public.bank_accounts where pluggy_account_id = 'acc-teste-a') = 1204, 'FALHOU: outro espaço mexeu na conta'; end $$;
-- dia de fechamento: quem é do espaço define; outro espaço não alcança
insert into public.bank_accounts (household_id, owner_id, pluggy_account_id, item_id, institution, kind, name, credit_limit_cents, available_limit_cents)
select m.household_id, m.user_id, 'card-teste-a', 'item-a', 'Banco Teste', 'credit', 'Gold', 130000, 14879
from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select public.set_card_close_day((select id from public.bank_accounts where pluggy_account_id = 'card-teste-a'), 10);
do $$ begin assert (select close_day from public.bank_accounts where pluggy_account_id = 'card-teste-a') = 10, 'FALHOU: não salvou o dia'; end $$;
select pg_temp.expect_error($q$ select public.set_card_close_day((select id from public.bank_accounts where pluggy_account_id = 'card-teste-a'), 40) $q$, 'invalid_day');
reset role;
create temp table card_alvo as select id from public.bank_accounts where pluggy_account_id = 'card-teste-a';
grant select on card_alvo to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
select pg_temp.expect_error($q$ select public.set_card_close_day((select id from card_alvo), 5) $q$, 'not_found');
reset role;
do $$ begin assert (select close_day from public.bank_accounts where pluggy_account_id = 'card-teste-a') = 10, 'FALHOU: outro espaço mudou o dia'; end $$;
\echo 'OK: bancos isolados por espaço'

-- cartões e contas à mão: o espaço cadastra e atualiza; a fatura vira uma conta só por mês; outro espaço não alcança
reset role;
create temp table hh_c as select household_id from public.household_members where user_id = '00000000-0000-0000-0000-00000000000c';
grant select on hh_c to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into public.bank_accounts (household_id, owner_id, institution, kind, name, balance_cents)
select m.household_id, m.user_id, 'Banco Manual', 'bank', 'Banco Manual', 50000
from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.bank_accounts (household_id, owner_id, institution, kind, name, credit_limit_cents, available_limit_cents, close_day, due_day)
select m.household_id, m.user_id, 'Banco Manual', 'credit', 'Banco Manual', 130000, 50000, 10, 17
from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a';
update public.bank_accounts set balance_cents = 40000 where institution = 'Banco Manual' and kind = 'bank';
do $$ begin assert (select balance_cents from public.bank_accounts where institution = 'Banco Manual' and kind = 'bank') = 40000, 'FALHOU: não atualizou o saldo'; end $$;
select pg_temp.expect_error($q$
  insert into public.bank_accounts (household_id, owner_id, pluggy_account_id, institution, kind, name)
  select m.household_id, m.user_id, 'falso', 'X', 'bank', 'X' from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a'
$q$, 'permission denied');
select pg_temp.expect_error($q$
  insert into public.bank_accounts (household_id, owner_id, institution, kind, name)
  select (select household_id from hh_c), '00000000-0000-0000-0000-00000000000a', 'X', 'bank', 'X'
$q$, 'row-level security');
select pg_temp.expect_error($q$
  insert into public.bank_accounts (household_id, owner_id, institution, kind, name)
  select m.household_id, '00000000-0000-0000-0000-00000000000c', 'X', 'bank', 'X' from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a'
$q$, 'row-level security');
select public.save_card_bill((select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit'), 77451, current_date + 20, 19890, 'Fatura Banco Manual');
select public.save_card_bill((select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit'), 77454, current_date + 20, null, 'Fatura Banco Manual');
do $$ begin
  assert (select count(*) from public.bills where source_key like 'card:%') = 1, 'FALHOU: fatura duplicou';
  assert (select amount_cents from public.bills where source_key like 'card:%') = 77454, 'FALHOU: fatura não atualizou o valor';
  assert (select card_bank from public.bills where source_key like 'card:%') = 'Banco Manual', 'FALHOU: fatura sem banco';
  assert (select bill_cents from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit') = 77454, 'FALHOU: cartão sem a fatura';
  assert (select available_limit_cents from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit') = 19890, 'FALHOU: limite livre sumiu';
end $$;
select pg_temp.expect_error($q$ select public.save_card_bill((select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit'), -1, current_date, null, null) $q$, 'invalid_amount');
reset role;
create temp table card_manual as select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit';
grant select on card_manual to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
select pg_temp.expect_error($q$ select public.save_card_bill((select id from card_manual), 100, current_date, null, null) $q$, 'not_found');
reset role;
do $$ begin assert (select bill_cents from public.bank_accounts where id = (select id from card_manual)) = 77454, 'FALHOU: outro espaço mudou a fatura'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
-- juntar com uma fatura que já estava no Início: vira a do cartão, sem criar outra
insert into public.bills (household_id, environment_id, direction, description, reference_month, due_date, status, created_by)
select m.household_id, (select e.id from public.environments e where e.household_id = m.household_id limit 1), 'payable', 'F01 Banco Manual',
       date_trunc('month', current_date + 60)::date, current_date + 60, 'open', m.user_id
from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a';
select public.save_card_bill((select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit'), 50000, current_date + 60, null, null,
  (select id from public.bills where description = 'F01 Banco Manual'));
do $$ begin
  assert (select count(*) from public.bills where reference_month = date_trunc('month', current_date + 60)::date and (description = 'F01 Banco Manual' or source_key like 'card:%')) = 1, 'FALHOU: juntou criando outra';
  assert (select amount_cents from public.bills where description = 'F01 Banco Manual') = 50000, 'FALHOU: não levou o valor';
  assert (select source_key from public.bills where description = 'F01 Banco Manual') like 'card:%', 'FALHOU: não virou a do cartão';
end $$;
select public.save_card_bill((select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit'), 51000, current_date + 60, null, null, null);
do $$ begin assert (select count(*) from public.bills where description like '%Banco Manual%') = 2, 'FALHOU: atualizar de novo duplicou'; end $$;
select pg_temp.expect_error($q$ select public.save_card_bill((select id from public.bank_accounts where institution = 'Banco Manual' and kind = 'credit'), 1, current_date + 200, null, null,
  (select id from public.bills where description = 'F01 Banco Manual')) $q$, 'invalid_merge');
delete from public.bank_accounts where institution = 'Banco Manual';
reset role;
do $$ begin assert (select count(*) from public.bank_accounts where institution = 'Banco Manual') = 0, 'FALHOU: não removeu'; end $$;
delete from public.bills where source_key like 'card:%' or description = 'F01 Banco Manual';
\echo 'OK: cartões à mão isolados e fatura sem duplicar'

-- importação: entra uma vez só, extrato vira pago na data do banco, outro espaço não importa
create temp table env_a as
  select e.id from public.environments e join public.household_members m on m.household_id = e.household_id
  where m.user_id = '00000000-0000-0000-0000-00000000000a' limit 1;
grant select on env_a to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$
declare r jsonb; items jsonb := '[
  {"key":"imp:luz:payable:23803:2026-12","direction":"payable","description":"Luz","amount_cents":23803,"reference_month":"2026-12-01","due_date":null,"notes":"Luz 238,03"},
  {"key":"ofx:123:abc","direction":"payable","description":"Mercado","amount_cents":5000,"reference_month":"2026-12-01","due_date":"2026-12-05","paid_on":"2026-12-05"}
]';
begin
  r := public.import_bills((select id from env_a), items);
  assert (r->>'inserted')::int = 2 and (r->>'inserted_cents')::bigint = 28803, 'FALHOU: importação ' || r::text;
  r := public.import_bills((select id from env_a), items);
  assert (r->>'inserted')::int = 0 and (r->>'skipped')::int = 2 and (r->>'skipped_cents')::bigint = 28803, 'FALHOU: duplicou ' || r::text;
  assert (select status from public.bills where source_key = 'ofx:123:abc') = 'paid', 'FALHOU: extrato não ficou pago';
  assert (select status from public.bills where source_key = 'imp:luz:payable:23803:2026-12') = 'open', 'FALHOU: conta importada não pode nascer paga';
  assert (select paid_on from public.bill_payments p join public.bills b on b.id = p.bill_id where b.source_key = 'ofx:123:abc') = '2026-12-05', 'FALHOU: data do pagamento';
end $$;
select pg_temp.expect_error($q$ select public.import_bills((select id from env_a), '[{"key":"x","direction":"payable","description":"a","reference_month":"2026-12-01"}]') $q$, 'invalid_key');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
select pg_temp.expect_error($q$ select public.import_bills((select id from env_a), '[{"key":"imp:x","direction":"payable","description":"a","reference_month":"2026-12-01"}]') $q$, 'invalid_environment');
reset role;
\echo 'OK: importação sem duplicar e isolada por espaço'

-- pagamento visto no banco: confirma com data e valor do banco; não reutiliza; outro espaço não alcança
insert into public.bank_transactions (household_id, owner_id, account_id, pluggy_tx_id, occurred_on, description, amount_cents, direction)
select a.household_id, a.owner_id, a.id, 'tx-fatura-a', '2026-12-18', 'Pagamento recebido', 69963, 'in'
from public.bank_accounts a where a.pluggy_account_id = 'card-teste-a';
insert into public.bills (household_id, environment_id, direction, description, amount_cents, reference_month, due_date, created_by)
select e.household_id, e.id, 'payable', 'F01 Banco Teste', null, '2026-12-01', '2026-12-17', '00000000-0000-0000-0000-00000000000a'
from public.environments e where e.id = (select id from env_a);
create temp table alvo_pag as
  select (select id from public.bills where description = 'F01 Banco Teste') as bill,
         (select id from public.bank_transactions where pluggy_tx_id = 'tx-fatura-a') as tx,
         (select household_id from public.bills where description = 'F01 Banco Teste') as hh;
grant select on alvo_pag to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
select pg_temp.expect_error($q$ select public.confirm_bank_payment((select bill from alvo_pag), (select tx from alvo_pag)) $q$, 'not_found');
select pg_temp.expect_error($q$ insert into public.bank_match_dismissals (household_id, bill_id, bank_tx_id, created_by) values ((select hh from alvo_pag), (select bill from alvo_pag), (select tx from alvo_pag), '00000000-0000-0000-0000-00000000000c') $q$, 'row-level security');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select public.confirm_bank_payment((select bill from alvo_pag), (select tx from alvo_pag));
do $$ begin
  assert (select status from public.bills where id = (select bill from alvo_pag)) = 'paid', 'FALHOU: não ficou paga';
  assert (select amount_cents from public.bills where id = (select bill from alvo_pag)) = 69963, 'FALHOU: valor do banco';
  assert (select paid_on from public.bill_payments where bank_tx_id = (select tx from alvo_pag)) = '2026-12-18', 'FALHOU: data do banco';
end $$;
select pg_temp.expect_error($q$ select public.confirm_bank_payment((select bill from alvo_pag), (select tx from alvo_pag)) $q$, 'bill_not_open');
reset role;
\echo 'OK: pagamentos vistos no banco confirmam com data do banco e ficam no espaço'

-- fatura que repete: nasce no mês seguinte sem valor; recorrência comum sem valor continua sem gerar
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into public.recurring_rules (household_id, environment_id, direction, description, amount_cents, day_of_month, starts_on, created_by, card_bank, card_owner)
select e.household_id, e.id, 'payable', 'Fatura Banco Teste · Ana', null, 17, '2027-01-01', '00000000-0000-0000-0000-00000000000a', 'Banco Teste', '00000000-0000-0000-0000-00000000000a'
from public.environments e where e.id = (select id from env_a);
insert into public.recurring_rules (household_id, environment_id, direction, description, amount_cents, day_of_month, starts_on, created_by)
select e.household_id, e.id, 'payable', 'Variável qualquer', null, 5, '2027-01-01', '00000000-0000-0000-0000-00000000000a'
from public.environments e where e.id = (select id from env_a);
select public.generate_recurring_bills('2027-01-01');
select public.generate_recurring_bills('2027-01-01');
do $$ begin
  assert (select count(*) from public.bills where description = 'Fatura Banco Teste · Ana' and reference_month = '2027-01-01') = 1, 'FALHOU: fatura não repetiu (ou duplicou)';
  assert (select amount_cents is null and due_date = '2027-01-17' and card_bank = 'Banco Teste' from public.bills where description = 'Fatura Banco Teste · Ana'), 'FALHOU: fatura deve nascer sem valor, no dia, com o banco';
  assert (select count(*) from public.bills where description = 'Variável qualquer') = 0, 'FALHOU: recorrência comum sem valor não deve gerar';
end $$;
-- editar como pessoa comum (não admin): o app manda banco e dono da fatura em toda edição
update public.bills set card_bank = 'Banco Teste', card_owner = '00000000-0000-0000-0000-00000000000a', description = 'Fatura Banco Teste · Ana' where description = 'Fatura Banco Teste · Ana';
update public.bills set card_bank = null, card_owner = null where description = 'F01 Banco Teste';
update public.recurring_rules set card_bank = 'Banco Teste', card_owner = null where description = 'Fatura Banco Teste · Ana';
reset role;
delete from public.bills where description in ('Fatura Banco Teste · Ana', 'Variável qualquer');
delete from public.recurring_rules where description in ('Fatura Banco Teste · Ana', 'Variável qualquer');
\echo 'OK: faturas repetem sem valor e sem duplicar'

-- Esconder saldo: o espaço esconde e mostra; outro espaço não mexe.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into public.bank_accounts (household_id, owner_id, institution, kind, name, balance_cents)
select m.household_id, m.user_id, 'Banco Oculto', 'bank', 'Banco Oculto', -500000
from public.household_members m where m.user_id = '00000000-0000-0000-0000-00000000000a';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set role authenticated;
update public.bank_accounts set show_balance = false where institution = 'Banco Oculto';
reset role;
do $$ begin assert (select show_balance from public.bank_accounts where institution = 'Banco Oculto'), 'FALHOU: outro espaço escondeu o saldo'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
update public.bank_accounts set show_balance = false where institution = 'Banco Oculto';
do $$ begin assert not (select show_balance from public.bank_accounts where institution = 'Banco Oculto'), 'FALHOU: não escondeu o saldo'; end $$;
delete from public.bank_accounts where institution = 'Banco Oculto';
reset role;
do $$ begin raise notice 'OK: esconder saldo só pelo próprio espaço'; end $$;
