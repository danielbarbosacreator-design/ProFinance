import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BillItem } from "@/components/finance/bill-item";
import { AnimatedMoney } from "@/components/motion/animated-money";
import { PageTransition } from "@/components/motion/page-transition";
import { isOverdue, type Bill } from "@/lib/finance/calc";
import { getBillsForMonth, getBusinessEntries, getOpenBills, loadContext, monthRange } from "@/lib/finance/data";
import { monthSummary } from "@/lib/finance/overview";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Início" };

export default function HomePage({ searchParams }: PageProps<"/painel">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Suspense fallback={<HomeSkeleton />}>
          <Home searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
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

  const [monthBills, openBills, monthEntries] = await Promise.all([
    getBillsForMonth(month, null),
    getOpenBills(null),
    getBusinessEntries(start, end),
  ]);

  const s = monthSummary(monthBills, monthEntries);
  // em aberto até o mês exibido (inclui atrasadas de meses anteriores)
  const upToMonth = openBills.filter((b) => b.referenceMonth <= month);
  const toPay = upToMonth.filter((b) => b.direction === "payable").sort(byUrgency(today));
  // entradas do mês: tudo que foi lançado como entrada, sem separar "recebido"
  const entries = monthBills
    .filter((b) => b.direction === "receivable" && b.status !== "canceled")
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  const paid = monthBills.filter((b) => b.direction === "payable" && b.status === "paid");
  const lateCount = toPay.filter((b) => isOverdue(b, today)).length;
  const unknownToPay = toPay.filter((b) => b.amountCents === null).length;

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
      <section className="hero-card rise rounded-3xl p-6">
        <Flow label="Entra" arrow="↓" value={s.inTotal} note={`${entries.length} entrada(s) no mês`} color="bg-chart-in" pct={(s.inTotal / max) * 100} href="#entradas" />
        <div className="h-6" />
        <Flow label="Sai" arrow="↑" value={s.outTotal} note={`já pago ${formatBRL(s.outDone)}`} color="bg-chart-out" pct={(s.outTotal / max) * 100} href="#contas" />

        <div className="mt-6 flex items-end justify-between border-t border-line pt-5">
          <p className="text-sm text-muted">{positive ? "Sobra no mês" : "Falta no mês"}</p>
          <AnimatedMoney cents={Math.abs(s.result)} className={`money text-3xl font-semibold ${positive ? "text-brand" : "text-coral"}`} />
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
      <div className="rise grid grid-cols-2 gap-3" style={{ "--d": "80ms" } as React.CSSProperties}>
        <Link href={`/contas/nova?mes=${ym}&tipo=receber`} transitionTypes={["nav-forward"]} className="press rounded-2xl bg-brand px-4 py-3.5 text-center font-semibold text-on-brand hover:brightness-110">
          ↓ Lançar entrada
        </Link>
        <Link href={`/contas/nova?mes=${ym}&tipo=pagar`} transitionTypes={["nav-forward"]} className="press rounded-2xl border border-line bg-card px-4 py-3.5 text-center font-semibold hover:border-muted">
          ↑ Lançar conta
        </Link>
      </div>

      {/* Entradas: o que entra no mês (clientes, Pro Creator…) */}
      <section id="entradas" className="rise scroll-mt-20 rounded-3xl border border-line bg-card px-5 pt-5" style={{ "--d": "140ms" } as React.CSSProperties}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Entradas</h2>
          <p className="money font-semibold text-brand">{formatBRL(s.inTotal)}</p>
        </div>
        {entries.length ? (
          <ul className="stagger mt-1 divide-y divide-line">
            {entries.map((b) => (
              <BillItem key={b.id} bill={b} today={today} />
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-muted">Nenhuma entrada lançada neste mês.</p>
        )}
        <Link href={`/contas/nova?mes=${ym}&tipo=receber`} transitionTypes={["nav-forward"]} className="-mx-5 mt-1 block border-t border-line py-3.5 text-center text-sm font-semibold text-brand hover:bg-field">
          + Lançar entrada
        </Link>
      </section>

      {/* Contas pendentes */}
      <section id="contas" className="rise scroll-mt-20 rounded-3xl border border-line bg-card px-5 pt-5" style={{ "--d": "200ms" } as React.CSSProperties}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Contas pendentes</h2>
          <p className="money font-semibold">{formatBRL(restOf(toPay))}</p>
        </div>
        <p className="mt-0.5 text-xs text-muted">
          {toPay.length} em aberto
          {lateCount > 0 && <span className="text-coral"> · {lateCount} vencida(s)</span>}
          {unknownToPay > 0 && ` · ${unknownToPay} sem valor`}
        </p>
        {toPay.length ? (
          <ul className="stagger mt-1 divide-y divide-line">
            {toPay.map((b) => (
              <BillItem key={b.id} bill={b} today={today} />
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted">Nenhuma conta em aberto.</p>
        )}
        <Link href={`/contas/nova?mes=${ym}&tipo=pagar`} transitionTypes={["nav-forward"]} className="-mx-5 mt-1 block border-t border-line py-3.5 text-center text-sm font-semibold text-brand hover:bg-field">
          + Adicionar conta
        </Link>
      </section>

      {paid.length > 0 && (
        <details className="rise group rounded-3xl border border-line bg-card px-5 py-4" style={{ "--d": "260ms" } as React.CSSProperties}>
          <summary className="flex cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">Contas pagas</span>
            <span className="text-sm text-muted">
              {paid.length} <span className="inline-block transition group-open:rotate-90">›</span>
            </span>
          </summary>
          <ul className="reveal mt-2 divide-y divide-line">
            {paid.map((b) => (
              <BillItem key={b.id} bill={b} today={today} />
            ))}
          </ul>
        </details>
      )}

    </div>
  );
}

function Flow({
  label,
  arrow,
  value,
  note,
  color,
  pct,
  href,
}: {
  label: string;
  arrow: string;
  value: number;
  note: string;
  color: string;
  pct: number;
  href: string;
}) {
  return (
    <Link href={href} className="press block">
      <div className="flex items-end justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true">{arrow}</span>
          {label}
        </p>
        <AnimatedMoney cents={value} className="money text-[28px] font-semibold leading-none" />
      </div>
      <div className="mt-3 h-1.5 w-full rounded-full bg-field">
        <div className={`grow h-full rounded-full ${color}`} style={{ width: `${value > 0 ? Math.max(pct, 2) : 0}%` }} />
      </div>
      <p className="money mt-1.5 text-right text-xs text-muted">
        {note}
      </p>
    </Link>
  );
}
