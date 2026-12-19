import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BillRow } from "@/components/finance/bill-row";
import { EmptyState, FilterBar, Kpi, unknownHint } from "@/components/finance/bits";
import { FlowChart } from "@/components/finance/flow-chart";
import { Card } from "@/components/ui";
import { addDays, goalProgress, isOverdue, type BusinessEntry } from "@/lib/finance/calc";
import { buildOverview } from "@/lib/finance/overview";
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
import { shortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Painel" };

export default function FinanceDashboardPage({ searchParams }: PageProps<"/painel">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl bg-line/50" />
      ))}
    </div>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/painel">["searchParams"] }) {
  const ctx = await loadContext(searchParams);
  const { month, today, envId, environments } = ctx;
  const { start, end } = monthRange(month);
  const businessIds = new Set(environments.filter((e) => e.kind === "business").map((e) => e.id));

  const earliestBalance = environments
    .map((e) => e.openingBalanceOn)
    .filter((d): d is string => !!d)
    .sort()[0];

  const [bills, openBills, payments, monthEntries, goals, balanceEntries] = await Promise.all([
    getBillsForMonth(month, envId),
    getOpenBills(envId),
    getPayments(),
    getBusinessEntries(start, end),
    getGoals(),
    earliestBalance ? getAllBusinessEntriesSince(earliestBalance) : Promise.resolve([] as BusinessEntry[]),
  ]);

  const o = buildOverview({ today, envId, environments, monthBills: bills, openBills, payments, monthEntries, balanceEntries });
  const { payable, business, received, expected, paid, toPay, balance, missingBalance, projected } = o;
  const overdueAll = o.overdue;

  // Meta de lucro diário
  const goal = currentGoal(goals, today);
  const goalEntries = goal
    ? (await getBusinessEntries(goal.startsOn, goal.endsOn)).filter((e) =>
        goal.environmentId ? e.environmentId === goal.environmentId : businessIds.has(e.environmentId),
      )
    : [];
  const progress = goal ? goalProgress(goal, goalEntries, today) : null;
  const todayNet = progress?.days.find((d) => d.date === today)?.netCents ?? 0;

  const overdueList = openBills.filter((b) => b.direction === "payable" && isOverdue(b, today)).slice(0, 6);
  const upcoming = openBills
    .filter((b) => b.dueDate && b.dueDate >= today && b.dueDate <= addDays(today, 7))
    .slice(0, 6);
  const envName = (id: string) => (envId ? undefined : environments.find((e) => e.id === id)?.name);
  const params = { amb: envId, mes: month.slice(0, 7) };

  return (
    <div className="space-y-5">
      <FilterBar path="/painel" params={params} month={month} envId={envId} environments={environments}>
        <Link href="/contas/nova" className="rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-ink">
          + Conta
        </Link>
      </FilterBar>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Saldo disponível"
          value={balance === null ? "—" : formatBRL(balance)}
          tone={balance === null ? "muted" : balance < 0 ? "bad" : undefined}
          hint={
            balance === null ? (
              <Link href="/ajustes#ambientes" className="font-medium text-brand">
                Informe o saldo atual →
              </Link>
            ) : missingBalance > 0 ? (
              `${missingBalance} ambiente(s) sem saldo informado`
            ) : undefined
          }
        />
        <Kpi label="Receitas recebidas" value={formatBRL(received)} tone="good" />
        <Kpi label="Receitas previstas" value={formatBRL(expected)} hint="Não contam como recebidas" />
        <Kpi label="Despesas pagas" value={formatBRL(paid)} hint={`${payable.paidCount} de ${payable.count} contas`} />
        <Kpi label="Contas a pagar" value={formatBRL(toPay)} hint={unknownHint(payable.unknownCount)} />
        <Kpi
          label="Contas vencidas"
          value={formatBRL(overdueAll.overdueKnownCents)}
          tone={overdueAll.overdueCount ? "bad" : undefined}
          hint={`${overdueAll.overdueCount} conta(s)${overdueAll.overdueUnknownCount ? `, ${overdueAll.overdueUnknownCount} sem valor` : ""}`}
        />
        <Kpi
          label={balance === null ? "Previstas − a pagar" : "Saldo previsto no fim do mês"}
          value={formatBRL(projected)}
          tone={projected < 0 ? "bad" : "good"}
          hint={
            balance === null
              ? `Se as receitas previstas entrarem${payable.unknownCount ? "; sem contar contas a informar" : ""}`
              : payable.unknownCount
                ? "Sem contar contas a informar"
                : undefined
          }
        />
        <Kpi
          label="Lucro líquido dos negócios"
          value={formatBRL(business.netProfitCents)}
          tone={business.netProfitCents < 0 ? "bad" : undefined}
          hint="No mês"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <h2 className="mb-4 font-semibold">Receitas × despesas</h2>
          <FlowChart received={received} expected={expected} paid={paid} toPay={toPay} />
        </Card>

        <Card className="lg:col-span-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Meta de lucro diário</h2>
            <Link href={`/projecao?mes=${params.mes}`} className="text-sm font-medium text-brand">
              Projeção →
            </Link>
          </div>
          {goal && progress ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-muted">
                {shortDate(goal.startsOn)} a {shortDate(goal.endsOn)} · mínimo {formatBRL(goal.dailyMinCents)} · ideal{" "}
                {formatBRL(goal.dailyIdealCents)}
              </p>
              {today >= goal.startsOn && today <= goal.endsOn ? (
                <GoalBar value={todayNet} min={goal.dailyMinCents} ideal={goal.dailyIdealCents} label="Lucro de hoje" />
              ) : (
                <p className="text-sm">A meta começa em {shortDate(goal.startsOn)}.</p>
              )}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-paper p-2">
                  <p className="money text-base font-semibold">{formatBRL(progress.totalNetCents)}</p>
                  <p className="text-muted">lucro no período</p>
                </div>
                <div className="rounded-xl bg-paper p-2">
                  <p className="text-base font-semibold">
                    {progress.daysHitMin}/{progress.daysElapsed}
                  </p>
                  <p className="text-muted">dias na meta</p>
                </div>
                <div className="rounded-xl bg-paper p-2">
                  <p className="text-base font-semibold">{progress.daysLeft}</p>
                  <p className="text-muted">dias restantes</p>
                </div>
              </div>
              {goal.objective && <p className="text-xs text-muted">Objetivo: {goal.objective}</p>}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">
              Nenhuma meta ativa.{" "}
              <Link href="/ajustes#metas" className="font-medium text-brand">
                Criar meta
              </Link>
            </p>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <h2 className="px-4 pb-1 pt-4 font-semibold sm:px-5">Vencidas</h2>
          {overdueList.length ? (
            <ul className="divide-y divide-line">
              {overdueList.map((b) => (
                <BillRow key={b.id} bill={b} today={today} envName={envName(b.environmentId)} />
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-sm text-muted">Nenhuma conta vencida.</p>
          )}
        </Card>
        <Card flush>
          <h2 className="px-4 pb-1 pt-4 font-semibold sm:px-5">Próximos 7 dias</h2>
          {upcoming.length ? (
            <ul className="divide-y divide-line">
              {upcoming.map((b) => (
                <BillRow key={b.id} bill={b} today={today} envName={envName(b.environmentId)} />
              ))}
            </ul>
          ) : (
            <div className="px-4 pb-4 sm:px-5">
              <EmptyState title="Nada vencendo nos próximos dias" />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function GoalBar({ value, min, ideal, label }: { value: number; min: number; ideal: number; label: string }) {
  const pct = Math.min(Math.max(value / ideal, 0), 1) * 100;
  const minPct = (min / ideal) * 100;
  const status = value >= ideal ? "Meta ideal batida" : value >= min ? "Meta mínima batida" : `Faltam ${formatBRL(min - value)} para o mínimo`;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="money text-lg font-semibold">{formatBRL(value)}</span>
      </div>
      <div className="relative mt-2 h-3 rounded-full bg-paper">
        <div className="h-full rounded-full bg-[#23926f]" style={{ width: `${pct}%` }} />
        <div className="absolute inset-y-[-3px] w-[2px] bg-ink/60" style={{ left: `${minPct}%` }} title="Meta mínima" />
      </div>
      <p className={`mt-1.5 text-xs font-medium ${value >= min ? "text-brand" : "text-coral"}`}>
        {value >= min ? "✓ " : "● "}
        {status}
      </p>
    </div>
  );
}
