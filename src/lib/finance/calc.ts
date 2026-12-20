// Cálculos financeiros puros (sem banco). Tudo em centavos e datas AAAA-MM-DD.
// Regra: valor "a informar" (null) nunca entra em soma; é contado à parte.

export type BillStatus = "open" | "paid" | "renegotiating" | "canceled";
export type Direction = "payable" | "receivable";
export type EnvironmentKind = "personal" | "business" | "other";
export type EntryType =
  "revenue" | "ad_spend" | "platform_fee" | "operating_cost" | "withdrawal";

export type Bill = {
  id: string;
  environmentId: string;
  direction: Direction;
  description: string;
  category: string | null;
  categoryId: string | null;
  amountCents: number | null;
  referenceMonth: string;
  dueDate: string | null;
  status: BillStatus;
  installmentNumber: number | null;
  installmentTotal: number | null;
  notes: string | null;
  paidCents: number; // soma dos pagamentos registrados
  recurringRuleId?: string | null; // entrada/conta que se repete todo mês
  cardBank?: string | null; // fatura de cartão lançada à mão: banco
  cardOwner?: string | null; // e de quem é o cartão
};

/** Fatura de cartão: marcada como fatura, ou no padrão antigo dos nomes ("F01 Nubank", "Fatura Itaú"). */
export function isCardBill(
  b: Pick<Bill, "direction" | "description" | "cardBank">,
): boolean {
  if (b.direction !== "payable") return false;
  return (
    Boolean(b.cardBank) || /^(f\d{1,2}|fatura)\b/i.test(b.description.trim())
  );
}

export type Payment = {
  billId: string;
  environmentId: string;
  direction: Direction;
  amountCents: number;
  paidOn: string;
};

export type BusinessEntry = {
  id: string;
  environmentId: string;
  entryDate: string;
  type: EntryType;
  source: string | null;
  isRecurring: boolean;
  amountCents: number;
  notes: string | null;
};

export type Environment = {
  id: string;
  name: string;
  kind: EnvironmentKind;
  openingBalanceCents: number | null;
  openingBalanceOn: string | null;
};

export type ProfitGoal = {
  id: string;
  environmentId: string | null;
  startsOn: string;
  endsOn: string;
  dailyMinCents: number;
  dailyIdealCents: number;
  objective: string | null;
};

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------
const DAY = 86_400_000;
const toUTC = (iso: string) =>
  Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  return fromUTC(toUTC(iso) + days * DAY);
}

/** Quantidade de dias entre duas datas, contando as duas pontas. 0 se fim < início. */
export function daysInclusive(from: string, to: string): number {
  return Math.max(0, Math.round((toUTC(to) - toUTC(from)) / DAY) + 1);
}

// ---------------------------------------------------------------------------
// Contas
// ---------------------------------------------------------------------------

/** Quanto da conta já foi quitado. Conta marcada como paga sem registro de pagamento conta o valor cheio. */
export function settledCents(b: Bill): number {
  if (b.status === "canceled") return 0;
  if (b.status === "paid") return b.amountCents ?? b.paidCents;
  return b.paidCents;
}

/** Quanto falta. null = valor ainda não informado. */
export function remainingCents(b: Bill): number | null {
  if (b.status === "paid" || b.status === "canceled") return 0;
  if (b.amountCents === null) return null;
  return Math.max(b.amountCents - b.paidCents, 0);
}

export function isOpen(b: Bill): boolean {
  return b.status === "open" || b.status === "renegotiating";
}

export function isOverdue(b: Bill, today: string): boolean {
  return isOpen(b) && b.dueDate !== null && b.dueDate < today;
}

export type BillSummary = {
  count: number;
  paidCount: number;
  pendingCount: number;
  knownTotalCents: number;
  settledCents: number;
  remainingKnownCents: number;
  unknownCount: number; // pendentes sem valor informado
  overdueCount: number;
  overdueKnownCents: number;
  overdueUnknownCount: number;
};

export function summarizeBills(
  bills: Bill[],
  direction: Direction,
  today: string,
): BillSummary {
  const s: BillSummary = {
    count: 0,
    paidCount: 0,
    pendingCount: 0,
    knownTotalCents: 0,
    settledCents: 0,
    remainingKnownCents: 0,
    unknownCount: 0,
    overdueCount: 0,
    overdueKnownCents: 0,
    overdueUnknownCount: 0,
  };
  for (const b of bills) {
    if (b.direction !== direction || b.status === "canceled") continue;
    s.count++;
    if (b.status === "paid") s.paidCount++;
    else s.pendingCount++;
    if (b.amountCents !== null) s.knownTotalCents += b.amountCents;
    s.settledCents += settledCents(b);
    const rest = remainingCents(b);
    if (rest === null) s.unknownCount++;
    else s.remainingKnownCents += rest;
    if (isOverdue(b, today)) {
      s.overdueCount++;
      if (rest === null) s.overdueUnknownCount++;
      else s.overdueKnownCents += rest;
    }
  }
  return s;
}

// ---------------------------------------------------------------------------
// Negócio
// ---------------------------------------------------------------------------
export type BusinessSummary = {
  revenueCents: number;
  recurringRevenueCents: number;
  adSpendCents: number;
  platformFeesCents: number;
  operatingCostsCents: number;
  withdrawalsCents: number;
  netProfitCents: number; // faturamento - anúncios - taxas - custos (retirada não é custo)
};

export function summarizeBusiness(entries: BusinessEntry[]): BusinessSummary {
  const s = {
    revenueCents: 0,
    recurringRevenueCents: 0,
    adSpendCents: 0,
    platformFeesCents: 0,
    operatingCostsCents: 0,
    withdrawalsCents: 0,
    netProfitCents: 0,
  };
  for (const e of entries) {
    if (e.type === "revenue") {
      s.revenueCents += e.amountCents;
      if (e.isRecurring) s.recurringRevenueCents += e.amountCents;
    } else if (e.type === "ad_spend") s.adSpendCents += e.amountCents;
    else if (e.type === "platform_fee") s.platformFeesCents += e.amountCents;
    else if (e.type === "operating_cost")
      s.operatingCostsCents += e.amountCents;
    else if (e.type === "withdrawal") s.withdrawalsCents += e.amountCents;
  }
  s.netProfitCents =
    s.revenueCents -
    s.adSpendCents -
    s.platformFeesCents -
    s.operatingCostsCents;
  return s;
}

export function netProfitByDay(
  entries: BusinessEntry[],
  from: string,
  to: string,
): { date: string; netCents: number }[] {
  const days: { date: string; netCents: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days.push({
      date: d,
      netCents: summarizeBusiness(entries.filter((e) => e.entryDate === d))
        .netProfitCents,
    });
  }
  return days;
}

// ---------------------------------------------------------------------------
// Saldo disponível
// ---------------------------------------------------------------------------

/**
 * Saldo de um ambiente a partir do saldo informado: + recebimentos − pagamentos − custos do negócio
 * desde a data informada (inclusive). Retiradas saem do negócio e entram no ambiente pessoal.
 * Retorna null se o saldo inicial não foi informado.
 */
export function environmentBalance(
  env: Environment,
  payments: Payment[],
  entries: BusinessEntry[],
  personalEnvId: string | null,
): number | null {
  if (env.openingBalanceCents === null || env.openingBalanceOn === null)
    return null;
  const since = env.openingBalanceOn;
  let balance = env.openingBalanceCents;
  for (const p of payments) {
    if (p.environmentId !== env.id || p.paidOn < since) continue;
    balance += p.direction === "receivable" ? p.amountCents : -p.amountCents;
  }
  for (const e of entries) {
    if (e.entryDate < since) continue;
    if (e.environmentId === env.id) {
      balance += e.type === "revenue" ? e.amountCents : -e.amountCents;
    } else if (e.type === "withdrawal" && env.id === personalEnvId) {
      balance += e.amountCents;
    }
  }
  return balance;
}

// ---------------------------------------------------------------------------
// Metas e projeção
// ---------------------------------------------------------------------------
export type GoalProgress = {
  days: {
    date: string;
    netCents: number;
    hitMin: boolean;
    hitIdeal: boolean;
  }[];
  totalNetCents: number;
  daysElapsed: number;
  daysLeft: number; // contando hoje
  daysHitMin: number;
};

export function goalProgress(
  goal: ProfitGoal,
  entries: BusinessEntry[],
  today: string,
): GoalProgress {
  const lastElapsed = today < goal.endsOn ? today : goal.endsOn;
  const days =
    today < goal.startsOn
      ? []
      : netProfitByDay(entries, goal.startsOn, lastElapsed).map((d) => ({
          ...d,
          hitMin: d.netCents >= goal.dailyMinCents,
          hitIdeal: d.netCents >= goal.dailyIdealCents,
        }));
  const start = today > goal.startsOn ? today : goal.startsOn;
  return {
    days,
    totalNetCents: days.reduce((s, d) => s + d.netCents, 0),
    daysElapsed: days.length,
    daysLeft: daysInclusive(start, goal.endsOn),
    daysHitMin: days.filter((d) => d.hitMin).length,
  };
}

export type PayoffScenario = {
  dailyCents: number;
  projectedCents: number;
  coversDebt: boolean;
  differenceCents: number; // positivo = sobra; negativo = falta
  payoffDate: string | null; // dia em que quita, se quitar dentro do período
};

/**
 * Quanto é preciso por dia para quitar `needCents` entre `start` e `end` (inclusive),
 * e como ficam metas diárias fixas (ex.: 300, 500, 560, 1000).
 */
export function payoffPlan(
  needCents: number,
  start: string,
  end: string,
  dailyTargets: number[],
) {
  const daysLeft = daysInclusive(start, end);
  const need = Math.max(needCents, 0);
  const requiredDailyCents = daysLeft === 0 ? need : Math.ceil(need / daysLeft);
  const scenarios: PayoffScenario[] = dailyTargets.map((daily) => {
    const projected = daily * daysLeft;
    const daysToPay = need === 0 ? 0 : Math.ceil(need / daily);
    return {
      dailyCents: daily,
      projectedCents: projected,
      coversDebt: projected >= need,
      differenceCents: projected - need,
      payoffDate:
        need === 0
          ? start
          : daysToPay <= daysLeft
            ? addDays(start, daysToPay - 1)
            : null,
    };
  });
  return { daysLeft, needCents: need, requiredDailyCents, scenarios };
}

/** Parcelas futuras estimadas de contas parceladas (mesmo valor e dia, meses seguintes). Não grava nada. */
export function futureInstallments(
  bills: Bill[],
): {
  description: string;
  dueMonth: string;
  amountCents: number;
  label: string;
}[] {
  const out: {
    description: string;
    dueMonth: string;
    amountCents: number;
    label: string;
  }[] = [];
  for (const b of bills) {
    if (
      b.direction !== "payable" ||
      !b.installmentNumber ||
      !b.installmentTotal ||
      b.amountCents === null
    )
      continue;
    for (let n = b.installmentNumber + 1; n <= b.installmentTotal; n++) {
      const offset = n - b.installmentNumber;
      const [y, m] = b.referenceMonth.split("-").map(Number);
      const date = new Date(Date.UTC(y, m - 1 + offset, 1));
      out.push({
        description: b.description,
        dueMonth: date.toISOString().slice(0, 10),
        amountCents: b.amountCents,
        label: `${n}/${b.installmentTotal}`,
      });
    }
  }
  return out.sort((a, b) => a.dueMonth.localeCompare(b.dueMonth));
}
