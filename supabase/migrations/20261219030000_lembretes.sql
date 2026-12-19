-- Lembretes de vencimento por notificação (Web Push).
-- Cada aparelho que ativa os lembretes guarda aqui a sua assinatura.
-- As chaves do servidor (VAPID) e o segredo do agendamento ficam no schema private,
-- que não é exposto pela API: só o banco e a função de envio leem.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- Salvar a assinatura deste aparelho. Um aparelho pertence a quem entrou por último nele.
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from public.household_members m where m.user_id = v_user) then
    raise exception 'no_household' using errcode = 'P0001';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (v_user, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300));
end $$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- Configuração privada do envio.
create schema if not exists private;
revoke all on schema private from public;

create table private.push_config (
  id boolean primary key default true check (id),
  vapid_keys jsonb,               -- gerada pela função de envio na primeira execução
  app_server_key text,            -- chave pública (base64url) que o navegador usa para assinar
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.push_config default values;

-- Um envio por casal por dia, mesmo que o agendamento rode duas vezes.
create table private.push_log (
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (household_id, day)
);

-- Só a chave pública sai daqui, para quem está logado.
create or replace function public.push_public_key() returns text
language sql stable security definer set search_path = '' as $$
  select app_server_key from private.push_config where id
$$;

revoke all on function public.push_public_key() from public, anon;
grant execute on function public.push_public_key() to authenticated;

-- Agendamento diário às 8h de Brasília (11h UTC). Protegido para o banco de testes,
-- que não tem pg_cron/pg_net.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule(
      'profinance-lembretes',
      '0 11 * * *',
      $job$
        select net.http_post(
          url := 'https://pqtcfzlkrmmkxhlnmcsk.supabase.co/functions/v1/push-daily',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (select cron_secret from private.push_config where id)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $job$
    );
  end if;
end $$;
