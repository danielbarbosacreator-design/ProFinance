// Lembrete diário (8h de Brasília), chamado pelo pg_cron com o segredo do agendamento.
// Uma mensagem por espaço por dia, com o nome de cada pessoa: vencimentos de hoje e amanhã, entradas do dia,
// cartões que fecharam, o resumo da semana (segunda), o fim de semana livre (sexta) e a abertura do mês (dia 1),
// com o mês anterior encerrado e as últimas parcelas. Sem assunto, sem aviso.
import { appServer, json, sendTo, sql, type Sub } from "../_shared/push.ts";
import { briefing, firstName, type Item } from "../_shared/message.ts";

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

  // Teste manual (só quem tem o segredo do agendamento, ou seja, o próprio banco): um aviso para os aparelhos
  // de uma pessoa, sem registrar o dia e sem afetar o lembrete das 8h.
  const t = req.method === "POST" ? await req.json().catch(() => null) : null;
  if (t && typeof t.test_user === "string") {
    if (
      !/^[0-9a-f-]{36}$/i.test(t.test_user) ||
      typeof t.title !== "string" ||
      typeof t.body !== "string"
    )
      return json({ error: "bad test" }, 400);
    const own = await sql<
      Sub[]
    >`select id, endpoint, p256dh, auth from public.push_subscriptions where user_id = ${t.test_user}`;
    const url =
      typeof t.url === "string" && t.url.startsWith("/") ? t.url : "/painel";
    return json(
      await sendTo(own, {
        title: t.title.slice(0, 80),
        body: t.body.slice(0, 240),
        url,
        tag: "pf-teste",
      }),
    );
  }
  const today = dayBR(0);
  const tomorrow = dayBR(1);
  const yesterday = dayBR(-1);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = weekday === 1;
  const friday = weekday === 5;
  const weekendUntil = friday ? dayBR(3) : null;
  const firstOfMonth = today.endsWith("-01");
  const monthName = new Date(`${today}T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });
  const prev = new Date(`${today.slice(0, 8)}01T12:00:00Z`);
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  const prevMonthName = prev.toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });

  const subs = await sql<
    (Sub & {
      household_id: string;
      user_id: string;
      display_name: string | null;
    })[]
  >`
    select s.id, s.endpoint, s.p256dh, s.auth, s.user_id, m.household_id, p.display_name
    from public.push_subscriptions s
    join public.household_members m on m.user_id = s.user_id
    left join public.profiles p on p.id = s.user_id`;
  const households = [...new Set(subs.map((s) => s.household_id))];
  if (!households.length) return json({ today, households: 0 });

  const bills = await sql<(Item & { household_id: string })[]>`
    select b.household_id, b.description, b.due_date::text as due, b.amount_cents::int as amount,
           coalesce((select sum(p.amount_cents) from public.bill_payments p where p.bill_id = b.id), 0)::int as paid,
           coalesce(b.installment_total > 1 and b.installment_number = b.installment_total, false) as last
    from public.bills b
    where b.household_id in ${sql(households)}
      and b.direction = 'payable' and b.status in ('open', 'renegotiating')
      and b.due_date between (${today}::date - 90) and ${weekendUntil ?? tomorrow}::date
    order by b.due_date, b.description`;

  // Fechou ontem (dia limitado ao fim do mês) e a última atualização é de antes do fechamento.
  const cards = await sql<
    { household_id: string; id: string; institution: string }[]
  >`
    select a.household_id, a.id, a.institution
    from public.bank_accounts a
    where a.household_id in ${sql(households)}
      and a.kind = 'credit' and a.close_day is not null
      and least(a.close_day, extract(day from (date_trunc('month', ${yesterday}::date) + interval '1 month - 1 day'))::int)
          = extract(day from ${yesterday}::date)::int
      and (a.data_at is null or (a.data_at at time zone 'America/Sao_Paulo')::date < ${yesterday}::date)
    order by a.institution`;

  // Entradas previstas para hoje (ainda não recebidas).
  const incomes = await sql<(Item & { household_id: string })[]>`
    select b.household_id, b.description, b.due_date::text as due, b.amount_cents::int as amount,
           coalesce((select sum(p.amount_cents) from public.bill_payments p where p.bill_id = b.id), 0)::int as paid
    from public.bills b
    where b.household_id in ${sql(households)}
      and b.direction = 'receivable' and b.status in ('open', 'renegotiating')
      and b.due_date = ${today}::date
    order by b.amount_cents desc nulls last`;

  // Segunda: o que vence de hoje até domingo.
  const weeks = monday
    ? await sql<{ household_id: string; count: number; cents: number }[]>`
        select b.household_id, count(*)::int as count,
               coalesce(sum(greatest(b.amount_cents - coalesce((select sum(p.amount_cents) from public.bill_payments p where p.bill_id = b.id), 0), 0)), 0)::bigint as cents
        from public.bills b
        where b.household_id in ${sql(households)}
          and b.direction = 'payable' and b.status in ('open', 'renegotiating')
          and b.due_date between ${today}::date and (${today}::date + 6)
        group by b.household_id`
    : [];

  // Dia 1: contas do mês e cartões ainda sem a fatura do mês.
  const months = firstOfMonth
    ? await sql<{ household_id: string; count: number; cents: number }[]>`
        select b.household_id, count(*)::int as count, coalesce(sum(b.amount_cents), 0)::bigint as cents
        from public.bills b
        where b.household_id in ${sql(households)}
          and b.direction = 'payable' and b.status <> 'canceled'
          and b.reference_month = date_trunc('month', ${today}::date)::date
        group by b.household_id`
    : [];
  const awaiting = firstOfMonth
    ? await sql<{ household_id: string; institution: string }[]>`
        select a.household_id, a.institution
        from public.bank_accounts a
        where a.household_id in ${sql(households)} and a.kind = 'credit'
          and (a.bill_due_date is null or a.bill_due_date < date_trunc('month', ${today}::date)::date)
          and not exists (
            select 1 from public.bills b
            where b.household_id = a.household_id
              and b.source_key = 'card:' || a.id::text || ':' || to_char(${today}::date, 'YYYY-MM'))
        order by a.institution`
    : [];

  // Dia 1: o mês anterior terminou com tudo quitado? (havia contas e nenhuma ficou em aberto)
  const closed = firstOfMonth
    ? await sql<{ household_id: string }[]>`
        select b.household_id
        from public.bills b
        where b.household_id in ${sql(households)}
          and b.direction = 'payable' and b.status <> 'canceled'
          and b.reference_month = (date_trunc('month', ${today}::date) - interval '1 month')::date
        group by b.household_id
        having count(*) > 0 and count(*) filter (where b.status in ('open', 'renegotiating')) = 0`
    : [];
  // Dia 1: parcelamentos que terminam neste mês.
  const lasts = firstOfMonth
    ? await sql<(Item & { household_id: string })[]>`
        select b.household_id, b.description, b.due_date::text as due, b.amount_cents::int as amount, 0 as paid
        from public.bills b
        where b.household_id in ${sql(households)}
          and b.direction = 'payable' and b.status <> 'canceled'
          and b.installment_total > 1 and b.installment_number = b.installment_total
          and b.reference_month = date_trunc('month', ${today}::date)::date
        order by b.amount_cents desc nulls last`
    : [];

  const result = { today, households: 0, sent: 0, gone: 0, failed: 0 };
  for (const hh of households) {
    const week = weeks.find((w) => w.household_id === hh);
    const month = months.find((m) => m.household_id === hh);
    const ctx = {
      today,
      tomorrow,
      monday,
      weekendUntil,
      firstOfMonth,
      monthName,
      bills: bills.filter((b) => b.household_id === hh),
      incomes: incomes.filter((i) => i.household_id === hh),
      week: monday
        ? { count: Number(week?.count ?? 0), cents: Number(week?.cents ?? 0) }
        : null,
      month: firstOfMonth
        ? {
            count: Number(month?.count ?? 0),
            cents: Number(month?.cents ?? 0),
            awaiting: awaiting
              .filter((a) => a.household_id === hh)
              .map((a) => a.institution),
            closedPrev: closed.some((c) => c.household_id === hh)
              ? prevMonthName
              : null,
            lasts: lasts.filter((l) => l.household_id === hh),
          }
        : null,
      cards: cards
        .filter((c) => c.household_id === hh)
        .map((c) => ({ id: c.id, name: c.institution })),
    };
    if (!briefing({ ...ctx, name: null })) continue; // nada a dizer hoje
    const claimed =
      await sql`insert into private.push_log (household_id, day) values (${hh}, ${today}) on conflict do nothing returning day`;
    if (!claimed.length) continue; // já enviado hoje
    result.households++;
    // Cada pessoa recebe com o próprio nome.
    const mine = subs.filter((s) => s.household_id === hh);
    for (const uid of [...new Set(mine.map((s) => s.user_id))]) {
      const own = mine.filter((s) => s.user_id === uid);
      const msg = briefing({ ...ctx, name: firstName(own[0]?.display_name) });
      if (!msg) continue;
      const r = await sendTo(own, {
        title: msg.title,
        body: msg.body,
        url: msg.url,
        tag: `pf-${today}`,
      });
      result.sent += r.sent;
      result.gone += r.gone;
      result.failed += r.failed;
    }
  }
  return json(result);
});
