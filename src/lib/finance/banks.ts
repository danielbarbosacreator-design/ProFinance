import { APP_TIME_ZONE } from "../dates";

// Contas e cartões cadastrados pela pessoa (sem conexão com banco). Tudo calculado a partir dos registros.

export type BankAccount = {
  id: string;
  ownerId: string;
  institution: string;
  kind: "bank" | "credit";
  name: string;
  number: string | null;
  balanceCents: number | null;
  creditLimitCents: number | null;
  availableLimitCents: number | null;
  billCents: number | null;
  billDueDate: string | null;
  dataAt: string | null;
  brandColor: string | null;
  cardBrand: string | null;
  closeDay: number | null;
  dueDay: number | null;
  environmentId: string | null;
  /** Quando o limite livre foi informado (muda a cada compra; a fatura tem data própria). */
  limitAt: string | null;
  /** Conta: a pessoa pode esconder o saldo (some do cartão e do total; prints não salvam o saldo). */
  showBalance: boolean;
  updatedAt: string;
};

export type BankTx = {
  id: string;
  accountId: string;
  ownerId: string;
  occurredOn: string;
  description: string;
  amountCents: number;
  direction: "out" | "in";
};

export type CardView = BankAccount & {
  usedCents: number | null;
  usedPct: number | null;
  level: "ok" | "near" | "full" | "unknown";
};

export function isUuid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    text.trim(),
  );
}

/** Uso do limite de um cartão. Sem limite informado pelo banco, fica "unknown" (não inventa). */
export function cardView(acc: BankAccount): CardView {
  const limit = acc.creditLimitCents;
  const free = acc.availableLimitCents;
  if (limit === null || free === null || limit <= 0)
    return { ...acc, usedCents: null, usedPct: null, level: "unknown" };
  const used = Math.max(limit - free, 0);
  const pct = Math.min(Math.round((used / limit) * 100), 100);
  const level = free <= 0 ? "full" : pct >= 80 ? "near" : "ok";
  return { ...acc, usedCents: used, usedPct: pct, level };
}

/** Os dois números do topo, separados: dinheiro em conta e limite livre (nunca somados). */
export function bankSummary(accounts: BankAccount[]) {
  const banks = accounts.filter((a) => a.kind === "bank");
  const cards = accounts.filter((a) => a.kind === "credit").map(cardView);
  const sum = (xs: (number | null)[]) =>
    xs.reduce<number>((t, v) => t + (v ?? 0), 0);
  return {
    banks,
    cards,
    // Saldo escondido pela pessoa não entra no total.
    cashCents: sum(
      banks.filter((b) => b.showBalance).map((b) => b.balanceCents),
    ),
    freeLimitCents: sum(
      cards.map((c) =>
        c.availableLimitCents === null
          ? null
          : Math.max(c.availableLimitCents, 0),
      ),
    ),
    hasCash: banks.some((b) => b.showBalance && b.balanceCents !== null),
    hasLimit: cards.some((c) => c.availableLimitCents !== null),
  };
}

/** Compras nos cartões dentro do mês (só saídas; pagamento de fatura e estorno não contam). */
export function cardPurchasesInMonth(
  txs: BankTx[],
  cardIds: Set<string>,
  month: string,
) {
  const ym = month.slice(0, 7);
  const list = txs.filter(
    (t) =>
      t.direction === "out" &&
      cardIds.has(t.accountId) &&
      t.occurredOn.slice(0, 7) === ym,
  );
  return {
    count: list.length,
    cents: list.reduce((t, x) => t + x.amountCents, 0),
  };
}

// ---------- datas (ISO yyyy-mm-dd, sem fuso) ----------

/** Data no mês (m pode passar de 0–11) com o dia limitado ao último dia do mês. */
function dateWithDay(y: number, m: number, day: number): string {
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last)),
  )
    .toISOString()
    .slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export type Cycle = { openedOn: string; closesOn: string; dueOn: string };

/**
 * Fatura em que cai uma compra feita hoje. Compra no dia do fechamento já vai para a próxima.
 * openedOn é o fechamento anterior (início da fatura atual).
 */
export function purchaseCycle(
  today: string,
  closeDay: number,
  dueDay: number,
): Cycle {
  const [y, m] = today.split("-").map(Number);
  const thisClose = dateWithDay(y, m - 1, closeDay);
  const before = today < thisClose;
  const closesOn = before ? thisClose : dateWithDay(y, m, closeDay);
  const openedOn = before ? dateWithDay(y, m - 2, closeDay) : thisClose;
  const [cy, cm] = closesOn.split("-").map(Number);
  let dueOn = dateWithDay(cy, cm - 1, dueDay);
  if (dueOn <= closesOn) dueOn = dateWithDay(cy, cm, dueDay);
  return { openedOn, closesOn, dueOn };
}

/** Ciclo do cartão: precisa do dia que fecha e do dia que vence (os dois a pessoa informa no cadastro). */
export function cardCycle(
  card: Pick<BankAccount, "closeDay" | "billDueDate" | "dueDay">,
  today: string,
): Cycle | null {
  const due =
    card.dueDay ??
    (card.billDueDate ? Number(card.billDueDate.slice(8, 10)) : null);
  if (!card.closeDay || !due) return null;
  return purchaseCycle(today, card.closeDay, due);
}

/**
 * Precisa atualizar a fatura? Sim quando nunca foi informada ou quando o cartão fechou
 * depois da última atualização. closedOn é o dia do último fechamento (quando se sabe).
 */
export function billUpdateDue(
  card: Pick<
    BankAccount,
    "closeDay" | "billDueDate" | "dueDay" | "dataAt" | "billCents"
  >,
  today: string,
): { due: boolean; closedOn: string | null } {
  const cycle = cardCycle(card, today);
  const closedOn = cycle ? cycle.openedOn : null;
  if (card.billCents === null || !card.dataAt) return { due: true, closedOn };
  if (!closedOn) return { due: false, closedOn };
  return { due: card.dataAt.slice(0, 10) < closedOn, closedOn };
}

/**
 * Fatura atual: com o dia de fechamento, é a soma das compras desde o último fechamento até o próximo
 * (parcelas futuras que o banco já manda com data adiante ficam de fora).
 * (calculada dos registros). Sem ele, fica o saldo que o banco informa para o cartão.
 */
export function currentBill(
  card: BankAccount,
  txs: BankTx[],
  cycle: Cycle | null,
): { cents: number | null; fromPurchases: boolean } {
  if (!cycle) return { cents: card.balanceCents, fromPurchases: false };
  const cents = txs
    .filter(
      (t) =>
        t.accountId === card.id &&
        t.direction === "out" &&
        t.occurredOn >= cycle.openedOn &&
        t.occurredOn < cycle.closesOn,
    )
    .reduce((s, t) => s + t.amountCents, 0);
  return { cents, fromPurchases: true };
}

/** "Pra comprar hoje": o cartão com limite livre que empurra o pagamento para mais longe. */
export function bestCardToday<T extends BankAccount>(
  cards: T[],
  today: string,
): { card: T; cycle: Cycle } | null {
  let best: { card: T; cycle: Cycle } | null = null;
  for (const card of cards) {
    if (
      card.kind !== "credit" ||
      !card.availableLimitCents ||
      card.availableLimitCents <= 0
    )
      continue;
    const cycle = cardCycle(card, today);
    if (!cycle) continue;
    if (
      !best ||
      cycle.dueOn > best.cycle.dueOn ||
      (cycle.dueOn === best.cycle.dueOn &&
        card.availableLimitCents > (best.card.availableLimitCents ?? 0))
    )
      best = { card, cycle };
  }
  return best;
}

/**
 * Pagamento da última fatura, visto nas entradas do próprio cartão perto do vencimento
 * (de 10 dias antes até 30 depois). Só afirma "paga" quando a soma cobre o total.
 */
export function billPayment(
  card: BankAccount,
  txs: BankTx[],
): { paidOn: string } | null {
  if (card.billCents === null || card.billCents <= 0 || !card.billDueDate)
    return null;
  const from = addDays(card.billDueDate, -10);
  const to = addDays(card.billDueDate, 30);
  const ins = txs
    .filter(
      (t) =>
        t.accountId === card.id &&
        t.direction === "in" &&
        t.occurredOn >= from &&
        t.occurredOn <= to,
    )
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  let sum = 0;
  for (const t of ins) {
    sum += t.amountCents;
    if (sum >= card.billCents) return { paidOn: t.occurredOn };
  }
  return null;
}

/** Parcela no fim da descrição ("Loja 2/3"). */
export function installment(
  description: string,
): { n: number; of: number } | null {
  const m = description.trim().match(/\s(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const n = Number(m[1]);
  const of = Number(m[2]);
  if (of < 2 || n < 1 || n > of) return null;
  return { n, of };
}

/** Descrição sem o "2/3" do fim (a parcela vira etiqueta). */
export function withoutInstallment(description: string): string {
  return installment(description)
    ? description.trim().replace(/\s\d{1,2}\/\d{1,2}$/, "")
    : description;
}

// ---------- cor do cartão ----------

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}
function mix(
  [r, g, b]: [number, number, number],
  [r2, g2, b2]: [number, number, number],
  t: number,
): string {
  const c = (a: number, z: number) => Math.round(a + (z - a) * t);
  return `rgb(${c(r, r2)} ${c(g, g2)} ${c(b, b2)})`;
}

/** Cores do cartão a partir da cor do banco (da tabela de cores dos bancos). Sem cor: grafite. */
export function cardTheme(hex: string | null) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) {
    return {
      background:
        "linear-gradient(150deg, #34343a 0%, #1e1e22 60%, #121214 100%)",
      shadow: "rgb(0 0 0 / 0.35)",
      ink: "#ffffff",
      dot: "#8e8e93",
    };
  }
  const c = rgb(hex.toLowerCase());
  const lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const black: [number, number, number] = [0, 0, 0];
  const white: [number, number, number] = [255, 255, 255];
  const glow = mix(c, white, 0.25).replace(")", " / 0.85)");
  return {
    background: `radial-gradient(120% 90% at 100% 0%, ${glow} 0%, transparent 55%), linear-gradient(150deg, ${hex} 0%, ${mix(c, black, 0.3)} 60%, ${mix(c, black, 0.55)} 100%)`,
    shadow: `rgb(${c[0]} ${c[1]} ${c[2]} / 0.28)`,
    ink: lum > 0.62 ? "#0b0b0c" : "#ffffff",
    dot: hex,
  };
}

/** Dias desde um momento (no fuso do app) até hoje; null sem data. */
export function daysSince(iso: string | null, today: string): number | null {
  if (!iso) return null;
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
  }).format(new Date(iso));
  return Math.max(
    0,
    Math.round((Date.parse(today) - Date.parse(day)) / 86400000),
  );
}

/** "há 5 dias" quando o número já pode estar velho (2 dias ou mais); null quando é recente. */
export function ageText(iso: string | null, today: string): string | null {
  const d = daysSince(iso, today);
  return d !== null && d >= 2 ? `há ${d} dias` : null;
}

/** Limite livre recente o bastante para sugerir onde comprar (muda a cada compra). */
export function limitFresh(
  card: Pick<BankAccount, "limitAt">,
  today: string,
  maxDays = 3,
): boolean {
  const d = daysSince(card.limitAt, today);
  return d !== null && d <= maxDays;
}
