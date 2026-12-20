// Texto do lembrete diário — puro, testado no projeto (src/lib/push-message.test.ts).
// Tom: o de um banco privado falando com quem está no comando. Curto, exato, com o nome da pessoa,
// sem exclamação e sem emoji. Mesmo em mês apertado nunca diminui ninguém: atraso "pede sua atenção".
// Uma mensagem por dia, no máximo, juntando o que importa; e cada toque abre a tela certa.

export type Item = {
  description: string;
  due: string;
  amount: number | null;
  paid: number;
  /** Última parcela de um parcelamento. */
  last?: boolean;
};

/** Cartão que fechou ontem e ainda não teve a fatura atualizada. */
export type ClosedCard = { id: string; name: string };

export type Briefing = {
  /** Primeiro nome da pessoa; null quando o perfil não tem um nome de verdade. */
  name: string | null;
  today: string;
  tomorrow: string;
  monday: boolean;
  /** Sexta-feira: até quando vai o fim de semana (a segunda, "AAAA-MM-DD"). */
  weekendUntil?: string | null;
  firstOfMonth: boolean;
  /** Nome do mês atual ("janeiro"). */
  monthName: string;
  /** A pagar em aberto, vencidas até amanhã. */
  bills: Item[];
  /** Entradas em aberto previstas para hoje. */
  incomes: Item[];
  /** Segunda-feira: a pagar de hoje até domingo. */
  week: { count: number; cents: number } | null;
  /** Dia 1: contas do mês e cartões ainda sem a fatura. */
  month: {
    count: number;
    cents: number;
    awaiting: string[];
    /** Nome do mês anterior quando ele terminou com tudo quitado. */
    closedPrev?: string | null;
    /** Parcelamentos que terminam neste mês. */
    lasts?: Item[];
  } | null;
  cards: ClosedCard[];
};

export type Push = { title: string; body: string; url: string };

const brl = (c: number) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const rest = (i: Item) =>
  i.amount === null ? null : Math.max(i.amount - i.paid, 0);
const total = (xs: Item[]) => xs.reduce((t, i) => t + (rest(i) ?? 0), 0);
const short = (i: Item) => i.description.split(" · ")[0].trim();
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "A", "A e B", "A, B e C", "A, B e mais 2". */
function names(xs: string[]) {
  if (xs.length <= 1) return xs.join("");
  if (xs.length <= 3)
    return `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`;
  return `${xs.slice(0, 2).join(", ")} e mais ${xs.length - 2}`;
}
const doBanco = (xs: string[]) => names(xs.map((x) => `do ${x}`));

/** "Daniel Barbosa" → "Daniel". Nome de usuário ("adrielibernardo") não vira saudação. */
export function firstName(display: string | null | undefined): string | null {
  const d = (display ?? "").trim();
  if (!d || (!/\s/.test(d) && d === d.toLowerCase())) return null;
  return cap(d.split(/\s+/)[0]);
}

const hi = (name: string | null, s: string) =>
  name ? `${name}, ${s}` : cap(s);

function amountLine(xs: Item[]) {
  const sem = xs.filter((i) => i.amount === null).length;
  const semTxt = sem
    ? ` ${sem === 1 ? "1 ainda sem valor" : `${sem} ainda sem valor`}.`
    : "";
  if (xs.length === 1)
    return rest(xs[0]) === null
      ? "Valor a informar."
      : `${brl(rest(xs[0])!)}.${xs[0].last ? " É a última parcela." : ""}`;
  return `${brl(total(xs))} no total. ${names(xs.map(short))}.${semTxt}`;
}

function attention(n: number) {
  return `${n} ${n === 1 ? "compromisso pede" : "compromissos pedem"} sua atenção.`;
}

function cardsLine(cards: ClosedCard[]) {
  const banks = cards.map((c) => c.name);
  return cards.length === 1
    ? `A fatura do ${banks[0]} fechou: envie o print.`
    : `As faturas ${doBanco(banks)} fecharam: envie os prints.`;
}

/** "Carro: última parcela neste mês. Depois dela, R$ 850,00 a menos por mês." */
function lastsLine(xs: Item[]) {
  if (!xs.length) return null;
  const cents = xs.reduce((t, i) => t + (i.amount ?? 0), 0);
  const known = xs.every((i) => i.amount !== null);
  const head =
    xs.length === 1
      ? `${short(xs[0])}: última parcela neste mês.`
      : `Últimas parcelas neste mês: ${names(xs.map(short))}.`;
  return known
    ? `${head} Depois ${xs.length === 1 ? "dela" : "delas"}, ${brl(cents)} a menos por mês.`
    : head;
}

function join(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join("\n");
}

/** A mensagem do dia (ou nada, quando não há o que dizer: silêncio também é cuidado). */
export function briefing(b: Briefing): Push | null {
  const hoje = b.bills.filter((i) => i.due === b.today);
  const amanha = b.bills.filter((i) => i.due === b.tomorrow);
  const vencidas = b.bills.filter((i) => i.due < b.today).length;
  const late = b.monday && vencidas > 0 && attention(vencidas);
  const cards = b.cards.length > 0 && cardsLine(b.cards);
  const entram =
    b.incomes.length > 0 && `Entram hoje: ${brl(total(b.incomes))}.`;

  if (hoje.length) {
    return {
      title:
        hoje.length === 1
          ? hi(b.name, `hoje vence ${short(hoje[0])}`)
          : hi(b.name, `hoje vencem ${hoje.length} compromissos`),
      body: join(
        amountLine(hoje),
        amanha.length > 0 && `Amanhã: ${brl(total(amanha))}.`,
        entram,
        late,
        cards,
      ),
      url: "/painel",
    };
  }

  // Dia 1: a abertura do mês vem primeiro; entradas e vencimentos de amanhã entram como linhas.
  if (b.firstOfMonth && b.month) {
    const m = b.month;
    return {
      title: `${cap(b.monthName)} está aberto`,
      body: join(
        m.closedPrev && `${cap(m.closedPrev)} encerrado com tudo quitado.`,
        `${m.count} ${m.count === 1 ? "compromisso" : "compromissos"}, ${brl(m.cents)}.${
          m.awaiting.length ? ` Faltam as faturas ${doBanco(m.awaiting)}.` : ""
        }`,
        lastsLine(m.lasts ?? []),
        entram,
        amanha.length > 0 && `Amanhã: ${brl(total(amanha))}.`,
        cards,
      ),
      url: "/painel",
    };
  }

  if (b.incomes.length) {
    const one = b.incomes.length === 1 ? b.incomes[0] : null;
    return {
      title: one
        ? rest(one) === null
          ? `${short(one)} prevista para hoje`
          : `${short(one)}: ${brl(rest(one)!)} previstos para hoje`
        : `${brl(total(b.incomes))} previstos para hoje`,
      body: join(
        "Confirme quando cair. O mês se ajusta sozinho.",
        amanha.length > 0 && `Amanhã vencem ${brl(total(amanha))}.`,
        late,
        cards,
      ),
      url: "/painel#entradas",
    };
  }

  if (amanha.length) {
    return {
      title:
        amanha.length === 1
          ? hi(b.name, `amanhã vence ${short(amanha[0])}`)
          : hi(b.name, `amanhã vencem ${amanha.length} compromissos`),
      body: join(amountLine(amanha), late, cards),
      url: "/painel",
    };
  }

  if (b.monday && b.week) {
    const w = b.week;
    return {
      title: b.name ? `Sua semana, ${b.name}` : "Sua semana",
      body: join(
        `${
          w.count
            ? `${w.count} ${w.count === 1 ? "compromisso" : "compromissos"}, ${brl(w.cents)}.`
            : "Nenhum compromisso até domingo."
        } ${vencidas ? attention(vencidas) : "Nada em atraso."}`,
        cards,
      ),
      url: vencidas ? "/contas/vencidas" : "/painel",
    };
  }

  // Sexta sem nada até segunda e sem atraso: o fim de semana é livre.
  const until = b.weekendUntil;
  if (
    until &&
    vencidas === 0 &&
    !b.bills.some((i) => i.due > b.today && i.due <= until)
  ) {
    return {
      title: b.name ? `Fim de semana livre, ${b.name}` : "Fim de semana livre",
      body: join("Nada vence até segunda.", cards),
      url:
        b.cards.length === 1
          ? `/cartoes/${b.cards[0].id}/atualizar`
          : b.cards.length
            ? "/cartoes/print"
            : "/painel",
    };
  }

  if (b.cards.length) {
    return {
      title:
        b.cards.length === 1
          ? `A fatura do ${b.cards[0].name} fechou`
          : `As faturas ${doBanco(b.cards.map((c) => c.name))} fecharam`,
      body:
        b.cards.length === 1
          ? "Envie o print e o mês fica completo."
          : "Envie os prints e o mês fica completo.",
      url:
        b.cards.length === 1
          ? `/cartoes/${b.cards[0].id}/atualizar`
          : "/cartoes/print",
    };
  }

  return null;
}
