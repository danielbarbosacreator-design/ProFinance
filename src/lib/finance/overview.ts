// Indicadores do painel e da projeção, calculados a partir dos registros (sem banco).
import {
  environmentBalance,
  goalProgress,
  payoffPlan,
  summarizeBills,
  summarizeBusiness,
  type Bill,
  type BusinessEntry,
  type Environment,
  type Payment,
  type ProfitGoal,
} from "./calc";

export type OverviewInput = {
  today: string;
  envId: string | null;
  environments: Environment[];
  monthBills: Bill[]; // contas do mês (já filtradas pelo ambiente, se houver)
  openBills: Bill[]; // contas em aberto de todos os meses (idem)
  payments: Payment[];
  monthEntries: BusinessEntry[]; // lançamentos de negócio do mês (todos os ambientes)
  balanceEntries: BusinessEntry[]; // lançamentos desde o saldo informado mais antigo
};

export function buildOverview(i: OverviewInput) {
  const env = i.environments.find((e) => e.id === i.envId) ?? null;
  const personalEnv = i.environments.find((e) => e.kind === "personal") ?? null;

  const business = summarizeBusiness(
    i.monthEntries.filter((e) => !i.envId || e.environmentId === i.envId),
  );
  // Retirada vira receita só na visão do ambiente pessoal (no consolidado contaria duas vezes)
  const withdrawalsIn =
    env && env.id === personalEnv?.id
      ? i.monthEntries
          .filter((e) => e.type === "withdrawal")
          .reduce((s, e) => s + e.amountCents, 0)
      : 0;
  const businessCosts =
    business.adSpendCents +
    business.platformFeesCents +
    business.operatingCostsCents;

  const payable = summarizeBills(i.monthBills, "payable", i.today);
  const receivable = summarizeBills(i.monthBills, "receivable", i.today);
  const overdueAll = summarizeBills(
    i.openBills.filter((b) => b.direction === "payable"),
    "payable",
    i.today,
  );

  const received =
    receivable.settledCents + business.revenueCents + withdrawalsIn;
  const expected = receivable.remainingKnownCents;
  const paid = payable.settledCents + businessCosts;
  const toPay = payable.remainingKnownCents;

  const scope = env ? [env] : i.environments;
  const balances = scope.map((e) =>
    environmentBalance(
      e,
      i.payments,
      i.balanceEntries,
      personalEnv?.id ?? null,
    ),
  );
  const known = balances.filter((b): b is number => b !== null);
  const balance = known.length ? known.reduce((s, b) => s + b, 0) : null;

  return {
    payable,
    receivable,
    business,
    overdue: overdueAll,
    received,
    expected,
    paid,
    toPay,
    balance,
    missingBalance: balances.length - known.length,
    // Sem saldo informado, não dá para saber de onde saiu o que já foi pago: mostra só previstas − a pagar
    projected: (balance ?? 0) + expected - toPay,
  };
}

export type ProjectionInput = {
  today: string;
  month: string; // AAAA-MM-01
  monthEnd: string;
  openBills: Bill[];
  balance: number | null;
  useBalance: boolean;
  useExpected: boolean;
  goal: ProfitGoal | null;
  goalEntries: BusinessEntry[]; // já filtrados pelos negócios da meta
  targets: number[];
};

export function buildProjection(p: ProjectionInput) {
  const periodEnd = p.goal ? p.goal.endsOn : p.monthEnd;
  const periodStart =
    p.goal && p.goal.startsOn > p.today ? p.goal.startsOn : p.today;
  const pending = p.openBills.filter((b) => b.referenceMonth <= p.month);
  const debt = summarizeBills(pending, "payable", p.today);
  const expected = summarizeBills(pending, "receivable", p.today);
  const useBalance = p.useBalance && p.balance !== null;
  const progress = p.goal ? goalProgress(p.goal, p.goalEntries, p.today) : null;
  // Lucro já feito só desconta se o saldo não estiver sendo usado (ele já estaria no saldo)
  const profitSoFar =
    !useBalance && progress ? Math.max(progress.totalNetCents, 0) : 0;
  const balanceUsed = useBalance ? Math.max(p.balance ?? 0, 0) : 0;
  const expectedUsed = p.useExpected ? expected.remainingKnownCents : 0;
  const need =
    debt.remainingKnownCents - balanceUsed - expectedUsed - profitSoFar;
  const targets = [
    ...new Set([
      ...p.targets,
      ...(p.goal ? [p.goal.dailyMinCents, p.goal.dailyIdealCents] : []),
    ]),
  ].sort((a, b) => a - b);
  return {
    periodStart,
    periodEnd,
    debt,
    expected,
    useBalance,
    balanceUsed,
    expectedUsed,
    profitSoFar,
    plan: payoffPlan(need, periodStart, periodEnd, targets),
  };
}

/**
 * Resumo simples do mês para a tela inicial: quanto entra, quanto sai e o que sobra.
 * Entra = contas a receber do mês (recebidas + previstas) + faturamento dos negócios.
 * Sai = contas a pagar do mês (pagas + a pagar) + custos dos negócios.
 * Valores "a informar" não entram na soma; são contados à parte.
 */
export function monthSummary(
  monthBills: Bill[],
  monthEntries: BusinessEntry[],
) {
  const live = monthBills.filter((b) => b.status !== "canceled");
  const recv = live.filter((b) => b.direction === "receivable");
  const pay = live.filter((b) => b.direction === "payable");
  const biz = summarizeBusiness(monthEntries);
  const bizCosts =
    biz.adSpendCents + biz.platformFeesCents + biz.operatingCostsCents;
  const sum = (xs: Bill[], f: (b: Bill) => number) =>
    xs.reduce((s, b) => s + f(b), 0);

  const inTotal = sum(recv, (b) => b.amountCents ?? 0) + biz.revenueCents;
  const inDone =
    sum(recv, (b) =>
      b.status === "paid" ? (b.amountCents ?? b.paidCents) : b.paidCents,
    ) + biz.revenueCents;
  const outTotal = sum(pay, (b) => b.amountCents ?? 0) + bizCosts;
  const outDone =
    sum(pay, (b) =>
      b.status === "paid" ? (b.amountCents ?? b.paidCents) : b.paidCents,
    ) + bizCosts;

  return {
    inTotal,
    inDone,
    outTotal,
    outDone,
    result: inTotal - outTotal,
    unknownIn: recv.filter((b) => b.amountCents === null).length,
    unknownOut: pay.filter((b) => b.amountCents === null).length,
  };
}

/**
 * "Por dia" do mês atual, só com o dinheiro que já entrou (receitas previstas não contam):
 * recebido no mês menos todas as contas do mês (pagas e a pagar), dividido pelos dias que faltam, hoje incluso.
 * Fora do mês atual não faz sentido e volta null.
 */
export function dailyRoom(
  s: { inDone: number; outTotal: number },
  today: string,
  month: string,
) {
  if (today.slice(0, 7) !== month.slice(0, 7)) return null;
  const [y, m, d] = today.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = lastDay - d + 1;
  const leftCents = s.inDone - s.outTotal;
  return {
    days,
    leftCents,
    perDayCents: leftCents > 0 ? Math.floor(leftCents / days) : 0,
  };
}
