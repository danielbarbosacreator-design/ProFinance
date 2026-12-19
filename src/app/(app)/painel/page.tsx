import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BillItem } from "@/components/finance/bill-item";
import { goalProgress, isOverdue, type Bill } from "@/lib/finance/calc";
import { currentGoal, getBillsForMonth, getBusinessEntries, getGoals, getOpenBills, loadContext, monthRange } from "@/lib/finance/data";
import { monthSummary } from "@/lib/finance/overview";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Início" };

export default function HomePage({ searchParams }: PageProps<"/painel">) {
  return (
    <div className="mx-auto max-w-xl">
      <Suspense fallback={<HomeSkeleton />}>
        <Home searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="h-6 w-40 animate-pulse rounded bg-card" />
      <div className="h-72 animate-pulse rounded-3xl bg-card" />
      <div className="h-64 animate-pulse rounded-3xl bg-card" />
    </div>
  );
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

// Vencidas primeiro, depois por data; sem data no fim
function byUrgency(today: string) {
  return (a: Bill, b: Bill) => {
    const la = isOverdue(a, today) ? 0 : 1;
    const lb = isOverdue(b, today) ? 0 : 1;
    if (la !== lb) return la - lb;
    return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
  };
}

const restOf = (bills: Bill[]) => bills.reduce((t, b) => t + Math.max((b.amountCents ?? 0) - b.paidCents, 0), 0);

async function Home({ searchParams }: { searchParams: PageProps<"/painel">["searchParams"] }) {
  const ctx = await loadContext(searchParams);
  const { month, today, household, user } = ctx;
  const { start, end } = monthRange(month);

  const [monthBills, openBills, monthEntries, goals] = await Promise.all([
    getBillsForMonth(month, null),
    getOpenBills(null),
    getBusinessEntries(start, end),
    getGoals(),
  ]);

  const s = monthSummary(monthBills, monthEntries);
  // em aberto até o mês exibido (inclui atrasadas de meses anteriores)
  const upToMonth = openBills.filter((b) => b.referenceMonth <= month);
  const toPay = upToMonth.filter((b) => b.direction === "payable").sort(byUrgency(today));
  const toReceive = upToMonth.filter((b) => b.direction === "receivable").sort(byUrgency(today));
  const paid = monthBills.filter((b) => b.status === "paid");
  const lateCount = toPay.filter((b) => isOverdue(b, today)).length;
  const unknownToPay = toPay.filter((b) => b.amountCents === null).length;

  const goal = currentGoal(goals, today);
  const businessIds = new Set(ctx.environments.filter((e) => e.kind === "business").map((e) => e.id));
  let goalToday: number | null = null;
  if (goal && today >= goal.startsOn && today <= goal.endsOn) {
    const todays = (await getBusinessEntries(today, today)).filter((e) =>
      goal.environmentId ? e.environmentId === goal.environmentId : businessIds.has(e.environmentId),
    );
    goalToday = goalProgress(goal, todays, today).days.find((d) => d.date === today)?.netCents ?? 0;
  }

  const myName = household.members.find((m) => m.userId === user.id)?.name ?? "";
  const firstName = myName === "Sem nome" ? "" : myName.split(" ")[0];
  const max = Math.max(s.inTotal, s.outTotal, 1);
  const positive = s.result >= 0;
  const ym = month.slice(0, 7);

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">Olá{firstName ? `, ${firstName}` : ""}</p>
          <div className="-ml-1.5 mt-0.5 flex items-center">
            <Link href={`/painel?mes=${shiftMonth(month, -1)}`} className="rounded-full px-1.5 text-xl text-muted hover:text-ink" aria-label="Mês anterior">
              ‹
            </Link>
            <h1 className="text-xl font-semibold capitalize tracking-tight">
              {monthLabel(month)} <span className="text-muted">{month.slice(0, 4)}</span>
            </h1>
            <Link href={`/painel?mes=${shiftMonth(month, 1)}`} className="rounded-full px-1.5 text-xl text-muted hover:text-ink" aria-label="Próximo mês">
              ›
            </Link>
          </div>
        </div>
      </div>

      {/* Cartão principal: quanto entra, quanto sai, o que sobra */}
      <section className="hero-card rounded-3xl p-6">
        <Flow label="Entra" arrow="↓" value={s.inTotal} done={s.inDone} doneLabel="já recebido" color="bg-chart-in" pct={(s.inTotal / max) * 100} href={`/contas?mes=${ym}&tipo=receber`} />
        <div className="h-6" />
        <Flow label="Sai" arrow="↑" value={s.outTotal} done={s.outDone} doneLabel="já pago" color="bg-chart-out" pct={(s.outTotal / max) * 100} href={`/contas?mes=${ym}&tipo=pagar`} />

        <div className="mt-6 flex items-end justify-between border-t border-line pt-5">
          <p className="text-sm text-muted">{positive ? "Sobra no mês" : "Falta no mês"}</p>
          <p className={`money text-3xl font-semibold ${positive ? "text-brand" : "text-coral"}`}>{formatBRL(Math.abs(s.result))}</p>
        </div>
        {(s.unknownOut > 0 || s.unknownIn > 0) && (
          <p className="mt-3 text-xs text-muted">
            Fora da conta:{" "}
            {[s.unknownOut > 0 && `${s.unknownOut} conta(s) sem valor`, s.unknownIn > 0 && `${s.unknownIn} entrada(s) sem valor`]
              .filter(Boolean)
              .join(" · ")}
            .
          </p>
        )}
      </section>

      {/* Atalhos: entrada (dinheiro que entra) e conta a pagar (dinheiro que sai) */}
      <div className="grid grid-cols-2 gap-3">
        <Link href={`/contas/nova?mes=${ym}&tipo=receber`} className="rounded-2xl bg-brand px-4 py-3.5 text-center font-semibold text-on-brand hover:brightness-110">
          ↓ Lançar entrada
        </Link>
        <Link href={`/contas/nova?mes=${ym}&tipo=pagar`} className="rounded-2xl border border-line bg-card px-4 py-3.5 text-center font-semibold hover:border-muted">
          ↑ Lançar conta
        </Link>
      </div>

      {s.outDone > s.inDone && (
        <div className="rounded-2xl border border-warn/30 bg-warn-soft px-5 py-4">
          <p className="text-sm text-warn">
            Já saiu {formatBRL(s.outDone)} este mês, mas só {formatBRL(s.inDone)} está marcado como recebido. O que já caiu na conta, marque em <strong>Recebi</strong>; o que ainda não foi lançado, use <strong>Lançar entrada</strong>.
          </p>
        </div>
      )}

      {goal && goalToday !== null && (
        <Link href={`/projecao?mes=${ym}`} className="flex items-center justify-between rounded-2xl border border-line bg-card px-5 py-4 hover:border-muted">
          <div>
            <p className="text-xs text-muted">Lucro de hoje</p>
            <p className="money mt-0.5 font-semibold">
              {formatBRL(goalToday)} <span className="font-normal text-muted">/ meta {formatBRL(goal.dailyMinCents)}</span>
            </p>
          </div>
          <span className={`text-sm font-medium ${goalToday >= goal.dailyMinCents ? "text-brand" : "text-muted"}`}>
            {goalToday >= goal.dailyMinCents ? "✓ batida" : "Projeção ›"}
          </span>
        </Link>
      )}

      {/* Contas a pagar */}
      <section className="rounded-3xl border border-line bg-card px-5 pt-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Contas a pagar</h2>
          <p className="money font-semibold">{formatBRL(restOf(toPay))}</p>
        </div>
        <p className="mt-0.5 text-xs text-muted">
          {toPay.length} em aberto
          {lateCount > 0 && <span className="text-coral"> · {lateCount} vencida(s)</span>}
          {unknownToPay > 0 && ` · ${unknownToPay} sem valor`}
        </p>
        {toPay.length ? (
          <ul className="mt-1 divide-y divide-line">
            {toPay.map((b) => (
              <BillItem key={b.id} bill={b} today={today} />
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted">Nenhuma conta em aberto.</p>
        )}
        <Link href={`/contas/nova?mes=${ym}&tipo=pagar`} className="-mx-5 mt-1 block border-t border-line py-3.5 text-center text-sm font-semibold text-brand hover:bg-field">
          + Adicionar conta
        </Link>
      </section>

      {toReceive.length > 0 && (
        <section className="rounded-3xl border border-line bg-card px-5 pt-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Entradas a receber</h2>
            <p className="money font-semibold">{formatBRL(restOf(toReceive))}</p>
          </div>
          <ul className="mt-1 divide-y divide-line">
            {toReceive.map((b) => (
              <BillItem key={b.id} bill={b} today={today} />
            ))}
          </ul>
          <Link href={`/contas/nova?mes=${ym}&tipo=receber`} className="-mx-5 mt-1 block border-t border-line py-3.5 text-center text-sm font-semibold text-brand hover:bg-field">
            + Lançar entrada
          </Link>
        </section>
      )}

      {paid.length > 0 && (
        <details className="group rounded-3xl border border-line bg-card px-5 py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">Pagas e recebidas no mês</span>
            <span className="text-sm text-muted">
              {paid.length} <span className="inline-block transition group-open:rotate-90">›</span>
            </span>
          </summary>
          <ul className="mt-2 divide-y divide-line">
            {paid.map((b) => (
              <BillItem key={b.id} bill={b} today={today} />
            ))}
          </ul>
        </details>
      )}

      <p className="pb-2 text-center text-xs text-muted">
        Filtros, calendário e detalhes em{" "}
        <Link href={`/contas?mes=${ym}`} className="underline underline-offset-2 hover:text-ink">
          Contas
        </Link>
        .
      </p>
    </div>
  );
}

function Flow({
  label,
  arrow,
  value,
  done,
  doneLabel,
  color,
  pct,
  href,
}: {
  label: string;
  arrow: string;
  value: number;
  done: number;
  doneLabel: string;
  color: string;
  pct: number;
  href: string;
}) {
  return (
    <Link href={href} className="block">
      <div className="flex items-end justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true">{arrow}</span>
          {label}
        </p>
        <p className="money text-[28px] font-semibold leading-none">{formatBRL(value)}</p>
      </div>
      <div className="mt-3 h-1.5 w-full rounded-full bg-field">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value > 0 ? Math.max(pct, 2) : 0}%` }} />
      </div>
      <p className="money mt-1.5 text-right text-xs text-muted">
        {doneLabel} {formatBRL(done)}
      </p>
    </Link>
  );
}
