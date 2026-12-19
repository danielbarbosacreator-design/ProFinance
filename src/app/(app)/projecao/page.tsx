import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterBar, hrefWith } from "@/components/finance/bits";
import { Card } from "@/components/ui";
import { environmentBalance, futureInstallments, type BusinessEntry } from "@/lib/finance/calc";
import { buildProjection } from "@/lib/finance/overview";
import {
  currentGoal,
  getAllBusinessEntriesSince,
  getBillsForMonth,
  getBusinessEntries,
  getGoals,
  getOpenBills,
  getPayments,
  loadContext,
  monthRange,
} from "@/lib/finance/data";
import { monthLabel, shortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Projeção" };

const BASE_TARGETS = [30000, 50000, 56000, 100000];

export default function ProjectionPage({ searchParams }: PageProps<"/projecao">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-line/50" />}>
      <Projection searchParams={searchParams} />
    </Suspense>
  );
}

async function Projection({ searchParams }: { searchParams: PageProps<"/projecao">["searchParams"] }) {
  const sp = await searchParams;
  const ctx = await loadContext(searchParams);
  const { month, today, envId, environments } = ctx;
  const { end: monthEnd } = monthRange(month);
  const personalEnv = environments.find((e) => e.kind === "personal") ?? null;
  const businessIds = new Set(environments.filter((e) => e.kind === "business").map((e) => e.id));
  const scopeEnvs = envId ? environments.filter((e) => e.id === envId) : environments;
  const earliestBalance = scopeEnvs.map((e) => e.openingBalanceOn).filter((d): d is string => !!d).sort()[0];

  const [openBills, monthBills, goals, payments, balanceEntries] = await Promise.all([
    getOpenBills(envId),
    getBillsForMonth(month, envId),
    getGoals(),
    getPayments(),
    earliestBalance ? getAllBusinessEntriesSince(earliestBalance) : Promise.resolve([] as BusinessEntry[]),
  ]);

  const balances = scopeEnvs.map((e) => environmentBalance(e, payments, balanceEntries, personalEnv?.id ?? null));
  const known = balances.filter((b): b is number => b !== null);
  const balance = known.length ? known.reduce((s, b) => s + b, 0) : null;
  const useExpected = sp.previstas === "1";

  const goal = currentGoal(goals, today);
  const goalEntries = goal
    ? (await getBusinessEntries(goal.startsOn, goal.endsOn)).filter((e) =>
        goal.environmentId ? e.environmentId === goal.environmentId : businessIds.has(e.environmentId),
      )
    : [];
  const pr = buildProjection({
    today,
    month,
    monthEnd,
    openBills,
    balance,
    useBalance: sp.saldo !== "0",
    useExpected,
    goal,
    goalEntries,
    targets: BASE_TARGETS,
  });
  const { periodStart, periodEnd, debt, expected, useBalance, profitSoFar, plan } = pr;

  const futureIn = openBills.filter((b) => b.direction === "receivable" && (b.referenceMonth > month || (b.dueDate ?? "") > today));
  const futureOut = openBills.filter((b) => b.direction === "payable" && b.referenceMonth > month);
  const installments = futureInstallments(monthBills);
  const installmentsByMonth = new Map<string, number>();
  for (const i of installments) installmentsByMonth.set(i.dueMonth, (installmentsByMonth.get(i.dueMonth) ?? 0) + i.amountCents);

  const params = { amb: envId, mes: month.slice(0, 7), saldo: sp.saldo === "0" ? "0" : null, previstas: useExpected ? "1" : null };
  const toggle = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-medium ${on ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-white text-muted"}`;

  return (
    <div className="space-y-5">
      <FilterBar path="/projecao" params={params} month={month} envId={envId} environments={environments} />

      <Card className="bg-ink text-white">
        <p className="text-sm text-white/70">
          Para quitar as pendências até {monthLabel(month)} entre {shortDate(periodStart)} e {shortDate(periodEnd)} ({plan.daysLeft} dias)
        </p>
        <p className="money mt-2 text-4xl font-semibold tracking-tight">{formatBRL(plan.requiredDailyCents)}</p>
        <p className="mt-1 text-sm text-white/70">de lucro líquido por dia</p>
        {debt.unknownCount > 0 && (
          <p className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-xs text-white/85">
            Atenção: {debt.unknownCount} conta(s) ainda sem valor informado não entram nessa conta. O valor real necessário é maior.
          </p>
        )}
      </Card>

      <div className="flex flex-wrap gap-2">
        {balance !== null && (
          <Link href={hrefWith("/projecao", params, { saldo: useBalance ? "0" : null })} className={toggle(useBalance)}>
            {useBalance ? "✓ " : ""}Descontar saldo disponível ({formatBRL(balance)})
          </Link>
        )}
        <Link href={hrefWith("/projecao", params, { previstas: useExpected ? null : "1" })} className={toggle(useExpected)}>
          {useExpected ? "✓ " : ""}Contar receitas previstas ({formatBRL(expected.remainingKnownCents)})
        </Link>
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">Como chegamos nesse número</h2>
        <dl className="space-y-2 text-sm">
          <Line label="Pendências com valor informado" value={debt.remainingKnownCents} />
          {useBalance && <Line label="(−) Saldo disponível" value={-Math.max(balance ?? 0, 0)} />}
          {useExpected && <Line label="(−) Receitas previstas" value={-expected.remainingKnownCents} />}
          {profitSoFar > 0 && <Line label="(−) Lucro já feito no período" value={-profitSoFar} />}
          <div className="border-t border-line pt-2">
            <Line label="Falta conseguir" value={plan.needCents} bold />
          </div>
          <p className="text-xs text-muted">
            Receitas previstas só entram se você ligar a opção acima. Pendências sem valor: {debt.unknownCount}.
            {balance === null && " Saldo disponível não informado."}
          </p>
        </dl>
      </Card>

      <Card flush>
        <h2 className="px-4 pb-1 pt-4 font-semibold sm:px-5">Simulação de lucro diário</h2>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium sm:px-5">Por dia</th>
              <th className="px-2 py-2 text-right font-medium">No período</th>
              <th className="px-2 py-2 text-right font-medium">Resultado</th>
              <th className="px-4 py-2 text-right font-medium sm:px-5">Quita em</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {plan.scenarios.map((s) => {
              const isGoal = goal && (s.dailyCents === goal.dailyMinCents || s.dailyCents === goal.dailyIdealCents);
              return (
                <tr key={s.dailyCents} className={isGoal ? "bg-brand-soft/50" : ""}>
                  <td className="money px-4 py-2.5 font-semibold sm:px-5">
                    {formatBRL(s.dailyCents)}
                    {isGoal && <span className="ml-1 text-[10px] font-medium text-brand-ink">{s.dailyCents === goal.dailyMinCents ? "meta mín." : "meta ideal"}</span>}
                  </td>
                  <td className="money px-2 py-2.5 text-right">{formatBRL(s.projectedCents)}</td>
                  <td className={`money px-2 py-2.5 text-right font-medium ${s.coversDebt ? "text-brand" : "text-coral"}`}>
                    {s.coversDebt ? `sobra ${formatBRL(s.differenceCents)}` : `falta ${formatBRL(-s.differenceCents)}`}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs sm:px-5">{s.payoffDate ? shortDate(s.payoffDate) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Entradas futuras previstas</h2>
          {futureIn.length ? (
            <ul className="space-y-2 text-sm">
              {futureIn.map((b) => (
                <li key={b.id} className="flex justify-between gap-3">
                  <span>
                    {b.description} <span className="text-xs text-muted">{b.dueDate ? shortDate(b.dueDate) : "sem data"}</span>
                  </span>
                  <span className="money">{b.amountCents === null ? "variável" : formatBRL(b.amountCents - b.paidCents)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nenhuma entrada prevista em aberto.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Despesas futuras</h2>
          {futureOut.length === 0 && installmentsByMonth.size === 0 ? (
            <p className="text-sm text-muted">Nada previsto para os próximos meses.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {futureOut.map((b) => (
                <li key={b.id} className="flex justify-between gap-3">
                  <span>{b.description}</span>
                  <span className="money">{b.amountCents === null ? "a informar" : formatBRL(b.amountCents)}</span>
                </li>
              ))}
              {[...installmentsByMonth.entries()].slice(0, 6).map(([m, v]) => (
                <li key={m} className="flex justify-between gap-3">
                  <span className="capitalize">
                    Parcelas de {monthLabel(m)} <span className="text-xs text-muted">(estimativa)</span>
                  </span>
                  <span className="money">{formatBRL(v)}</span>
                </li>
              ))}
            </ul>
          )}
          {installments.length > 0 && (
            <p className="mt-3 text-xs text-muted">Estimativa: próximas parcelas com o mesmo valor das contas parceladas deste mês.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function Line({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${bold ? "font-semibold" : ""}`}>
      <dt>{label}</dt>
      <dd className="money">{formatBRL(value)}</dd>
    </div>
  );
}
