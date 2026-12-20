-- Itens do MeuPluggy não podem ser atualizados pela API: o MeuPluggy busca no banco ~1x por dia.
-- Ler do Pluggy não gasta cota do Open Finance, então conferimos de hora em hora (minuto 15).
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'profinance-bancos') then
    perform cron.unschedule('profinance-bancos');
  end if;
  perform cron.schedule(
    'profinance-bancos',
    '15 * * * *',
    $job$
      select net.http_post(
        url := 'https://pqtcfzlkrmmkxhlnmcsk.supabase.co/functions/v1/pluggy-sync-all',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select cron_secret from private.push_config where id)
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
      );
    $job$
  );
end $$;
