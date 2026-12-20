// Lembrete diário (8h de Brasília), chamado pelo pg_cron com o segredo do agendamento.
// Avisa as contas que vencem hoje e amanhã; às segundas, também as vencidas;
// e os cartões que fecharam ontem sem a fatura atualizada.
import { appServer, json, sendTo, sql, type Sub } from "../_shared/push.ts";
import { message, type Item } from "../_shared/message.ts";

const dayBR = (offset = 0) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });

function safeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const [cfg] = await sql`select cron_secret from private.push_config where id`;
  if (
    !cfg ||
    !safeEqual(req.headers.get("x-cron-secret") ?? "", cfg.cron_secret)
  )
    return json({ error: "forbidden" }, 403);

  await appServer(); // garante as chaves na primeira execução
  const today = dayBR(0);
  const tomorrow = dayBR(1);
  const yesterday = dayBR(-1);
  const monday = new Date(`${today}T12:00:00Z`).getUTCDay() === 1;

  const subs = await sql<(Sub & { household_id: string })[]>`
    select s.id, s.endpoint, s.p256dh, s.auth, m.household_id
    from public.push_subscriptions s
    join public.household_members m on m.user_id = s.user_id`;
  const households = [...new Set(subs.map((s) => s.household_id))];
  if (!households.length) return json({ today, households: 0 });

  const bills = await sql<(Item & { household_id: string })[]>`
    select b.household_id, b.description, b.due_date::text as due, b.amount_cents::int as amount,
           coalesce((select sum(p.amount_cents) from public.bill_payments p where p.bill_id = b.id), 0)::int as paid
    from public.bills b
    where b.household_id in ${sql(households)}
      and b.direction = 'payable' and b.status in ('open', 'renegotiating')
      and b.due_date between (${today}::date - 90) and ${tomorrow}::date
    order by b.due_date, b.description`;

  // Fechou ontem (dia limitado ao fim do mês) e a última atualização é de antes do fechamento.
  const cards = await sql<{ household_id: string; id: string; institution: string }[]>`
    select a.household_id, a.id, a.institution
    from public.bank_accounts a
    where a.household_id in ${sql(households)}
      and a.kind = 'credit' and a.close_day is not null
      and least(a.close_day, extract(day from (date_trunc('month', ${yesterday}::date) + interval '1 month - 1 day'))::int)
          = extract(day from ${yesterday}::date)::int
      and (a.data_at is null or (a.data_at at time zone 'America/Sao_Paulo')::date < ${yesterday}::date)
    order by a.institution`;

  const result = { today, households: 0, sent: 0, gone: 0, failed: 0 };
  for (const hh of households) {
    const closed = cards
      .filter((c) => c.household_id === hh)
      .map((c) => ({ id: c.id, name: c.institution }));
    const msg = message(
      bills.filter((b) => b.household_id === hh),
      today,
      tomorrow,
      monday,
      closed,
    );
    if (!msg) continue;
    const claimed =
      await sql`insert into private.push_log (household_id, day) values (${hh}, ${today}) on conflict do nothing returning day`;
    if (!claimed.length) continue; // já enviado hoje
    const r = await sendTo(
      subs.filter((s) => s.household_id === hh),
      {
        title: msg.title,
        body: msg.body,
        url: msg.url ?? "/painel",
        tag: `pf-${today}`,
      },
    );
    result.households++;
    result.sent += r.sent;
    result.gone += r.gone;
    result.failed += r.failed;
  }
  return json(result);
});
