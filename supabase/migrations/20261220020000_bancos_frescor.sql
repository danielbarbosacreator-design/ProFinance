-- Quando o banco mandou os dados (não quando o app leu): mostrado na tela.
alter table public.bank_accounts add column if not exists data_at timestamptz;

-- A busca agendada agora pede dados novos ao banco e espera até ~45s: mais tempo de resposta.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'profinance-bancos') then
    perform cron.unschedule('profinance-bancos');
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
          timeout_milliseconds := 150000
        );
      $job$
    );
  end if;
end $$;
