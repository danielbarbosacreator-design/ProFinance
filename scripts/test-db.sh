#!/usr/bin/env bash
# Sobe um Postgres temporário, aplica o stub do Supabase, as migrações e os testes.
# Requer os binários do Postgres 15+ (initdb, pg_ctl, psql) no PATH ou em PG_BIN.
#
# Opcional: validar uma importação real sem tocar em nenhum banco de verdade
#   IMPORT_FILE=/caminho/importacao.json IMPORT_EMAIL=pessoa@email.com npm run test:db
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
WORK="$(mktemp -d)"
PORT="${PG_TEST_PORT:-54329}"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  chown -R postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() { "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

"${RUN_AS[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  "${PSQL[@]}" -f "$f"
done
"${PSQL[@]}" -o /dev/null -f "$ROOT/supabase/tests/rls_test.sql"
"${PSQL[@]}" -o /dev/null -f "$ROOT/supabase/tests/contas_test.sql"

if [ -n "${IMPORT_FILE:-}" ]; then
  : "${IMPORT_EMAIL:?defina IMPORT_EMAIL}"
  echo "Validando importação de $IMPORT_FILE (2 execuções)…"
  "${PSQL[@]}" -v email="$IMPORT_EMAIL" -v file="$IMPORT_FILE" <<'SQL'
insert into auth.users (id, email) values (gen_random_uuid(), :'email');
select set_config('imp.email', :'email', false) \gset
\set payload `cat :'file'`
create temp table p as select :'payload'::jsonb as j;
select public.admin_import(:'email', (select j from p)) as primeira \gset r1_
select public.admin_import(:'email', (select j from p)) as segunda \gset r2_
select :'r1_primeira'::jsonb - 'household_id' as primeira_execucao;
select (:'r2_segunda'::jsonb -> 'inserted') as segunda_execucao_inseriu;
do $$
declare
  r jsonb := (select public.admin_import(current_setting('imp.email'), (select j from p)));
  e jsonb := (select j -> 'expected' from p);
  k text;
begin
  foreach k in array array['payables','paid','pending','total_known_cents','paid_known_cents','pending_known_cents','receivable_known_cents'] loop
    if (r ->> k)::bigint <> (e ->> k)::bigint then
      raise exception 'divergência em %: banco=% esperado=%', k, r ->> k, e ->> k;
    end if;
  end loop;
  if (r -> 'inserted' ->> 'bills')::int <> 0 then
    raise exception 'importação repetida inseriu de novo';
  end if;
end $$;
\echo 'OK: totais da importação conferem com o esperado e não há duplicação'
SQL
fi
