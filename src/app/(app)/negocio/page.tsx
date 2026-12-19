import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, FilterBar, Kpi } from "@/components/finance/bits";
import { Card } from "@/components/ui";
import { environmentBalance, netProfitByDay, summarizeBusiness } from "@/lib/finance/calc";
import { currentGoal, getAllBusinessEntriesSince, getBusinessEntries, getGoals, getPayments, loadContext, monthRange } from "@/lib/finance/data";
import { shortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteEntry } from "./actions";
import { ENTRY_LABELS } from "@/lib/finance/labels";
import { EntryForm } from "./entry-form";

export const metadata: Metadata = { title: "Negócio" };

export default function BusinessPage({ searchParams }: PageProps<"/negocio">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-line/50" />}>
      <Business searchParams={searchParams} />
    </Suspense>
  );
}

async function Business({ searchParams }: { searchParams: PageProps<"/negocio">["searchParams"] }) {
  const ctx = await loadContext(searchParams);
  const { month, today, environments, household } = ctx;
  const businesses = environments.filter((e) => e.kind === "business");
  const env = businesses.find((e) => e.id === ctx.envId) ?? businesses[0];

  if (!env) {
    return (
      <EmptyState title="Nenhum ambiente de negócio">
        <Link href="/ajustes#ambientes" className="font-medium text-brand">
          Criar um ambiente do tipo “Negócio” →
        </Link>
      </EmptyState>
    );
  }

  const { start, end } = monthRange(month);
  const [entries, goals, payments, balanceEntries] = await Promise.all([
    getBusinessEntries(start, end, env.id),
    getGoals(),
    getPayments(),
    env.openingBalanceOn ? getAllBusinessEntriesSince(env.openingBalanceOn) : Promise.resolve([]),
  ]);

  const s = summarizeBusiness(entries);
  const todayS = summarizeBusiness(entries.filter((e) => e.entryDate === today));
  const balance = environmentBalance(env, payments, balanceEntries, null);
  const goal = currentGoal(
    goals.filter((g) => !g.environmentId || g.environmentId === env.id),
    today,
  );
  const lastDay = end < today ? end : today;
  const days = start <= lastDay ? netProfitByDay(entries, start, lastDay).reverse() : [];
  const daysWithData = days.filter((d) => entries.some((e) => e.entryDate === d.date) || (goal && d.date >= goal.startsOn && d.date <= goal.endsOn));
  const sources = [...new Set(entries.map((e) => e.source).filter((x): x is string => !!x))];
  const params = { amb: env.id, mes: month.slice(0, 7) };

  return (
    <div className="space-y-5">
      <FilterBar path="/negocio" params={params} month={month} envId={env.id} environments={businesses} showEnvs={businesses.length > 1} />
      {businesses.length === 1 && <p className="-mt-2 text-sm font-medium text-muted">{env.name}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Faturamento bruto" value={formatBRL(s.revenueCents)} hint={`Recorrente: ${formatBRL(s.recurringRevenueCents)}`} />
        <Kpi label="Anúncios" value={formatBRL(s.adSpendCents)} />
        <Kpi label="Taxas das plataformas" value={formatBRL(s.platformFeesCents)} />
        <Kpi label="Custos operacionais" value={formatBRL(s.operatingCostsCents)} />
        <Kpi label="Lucro líquido do mês" value={formatBRL(s.netProfitCents)} tone={s.netProfitCents < 0 ? "bad" : "good"} />
        <Kpi
          label="Lucro líquido de hoje"
          value={formatBRL(todayS.netProfitCents)}
          tone={goal && todayS.netProfitCents >= goal.dailyMinCents ? "good" : todayS.netProfitCents < 0 ? "bad" : undefined}
          hint={goal ? `Meta: ${formatBRL(goal.dailyMinCents)} a ${formatBRL(goal.dailyIdealCents)}` : undefined}
        />
        <Kpi label="Retiradas pessoais" value={formatBRL(s.withdrawalsCents)} />
        <Kpi
          label="Saldo da empresa"
          value={balance === null ? "—" : formatBRL(balance)}
          tone={balance === null ? "muted" : balance < 0 ? "bad" : undefined}
          hint={
            balance === null ? (
              <Link href="/ajustes#ambientes" className="font-medium text-brand">
                Informe o saldo atual →
              </Link>
            ) : (
              `desde ${shortDate(env.openingBalanceOn!)}`
            )
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <h2 className="mb-4 font-semibold">Novo lançamento</h2>
          <EntryForm householdId={household.id} environmentId={env.id} today={today} sources={sources} />
        </Card>

        <Card flush className="lg:col-span-3">
          <h2 className="px-4 pb-2 pt-4 font-semibold sm:px-5">Lucro por dia</h2>
          {daysWithData.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted">Nenhum lançamento neste mês.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium sm:px-5">Dia</th>
                  <th className="px-2 py-2 text-right font-medium">Lucro líquido</th>
                  <th className="px-4 py-2 text-right font-medium sm:px-5">Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {daysWithData.map((d) => {
                  const inGoal = goal && d.date >= goal.startsOn && d.date <= goal.endsOn;
                  return (
                    <tr key={d.date}>
                      <td className="px-4 py-2 sm:px-5">{shortDate(d.date)}</td>
                      <td className={`money px-2 py-2 text-right font-medium ${d.netCents < 0 ? "text-coral" : ""}`}>{formatBRL(d.netCents)}</td>
                      <td className="px-4 py-2 text-right text-xs sm:px-5">
                        {!inGoal ? (
                          <span className="text-muted">—</span>
                        ) : d.netCents >= goal.dailyIdealCents ? (
                          <span className="font-semibold text-brand">✓ ideal</span>
                        ) : d.netCents >= goal.dailyMinCents ? (
                          <span className="font-semibold text-brand">✓ mínima</span>
                        ) : (
                          <span className="font-semibold text-coral">● abaixo</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card flush>
        <h2 className="px-4 pb-2 pt-4 font-semibold sm:px-5">Lançamentos do mês</h2>
        {entries.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">Nada lançado ainda.</p>
        ) : (
          <ul className="divide-y divide-line">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="font-medium">
                    {ENTRY_LABELS[e.type]}
                    {e.source && <span className="font-normal text-muted"> · {e.source}</span>}
                    {e.isRecurring && <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-ink">recorrente</span>}
                  </p>
                  <p className="text-xs text-muted">{shortDate(e.entryDate)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`money font-semibold ${e.type === "revenue" ? "text-brand" : ""}`}>
                    {e.type === "revenue" ? "+" : "−"}
                    {formatBRL(e.amountCents)}
                  </span>
                  <form action={deleteEntry.bind(null, e.id)}>
                    <button className="text-xs text-muted hover:text-coral">Excluir</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
