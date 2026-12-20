import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { BillItem } from "@/components/finance/bill-item";
import { BillTabs } from "@/components/finance/bill-tabs";
import { AnimatedMoney } from "@/components/motion/animated-money";
import { Replay } from "@/components/motion/replay";
import { ThemeToggle } from "@/components/theme-toggle";
import { HideValuesToggle } from "@/components/hide-values-toggle";
import { LinkPending } from "@/components/link-pending";
import { getPaymentSuggestions } from "@/lib/finance/match-data";
import { PageTransition } from "@/components/motion/page-transition";
import {
  isCardBill,
  isOverdue,
  remainingCents,
  type Bill,
} from "@/lib/finance/calc";
import {
  getBillsForMonth,
  getBusinessEntries,
  getOpenBills,
  loadContext,
  monthRange,
} from "@/lib/finance/data";
import { dailyRoom, monthSummary } from "@/lib/finance/overview";
import { monthLabel, shortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { awaitingCardBills, type AwaitingBill } from "@/lib/finance/awaiting";
import { getBankAccounts } from "@/lib/finance/bank-data";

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
    <div className="space-y-5" aria-busy="true">
      <div className="h-11 w-40 animate-pulse rounded-full bg-card" />
      <div className="h-72 animate-pulse rounded-[28px] bg-card" />
      <div className="h-14 animate-pulse rounded-[18px] bg-card" />
      <div className="h-40 animate-pulse rounded-[22px] bg-card" />
    </div>
  );
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}
const shortMonth = (ym: string) => {
  const l = monthLabel(`${ym}-01`);
  return l.charAt(0).toUpperCase() + l.slice(1, 3);
};

// Vencidas primeiro, depois por data; sem data no fim
function byUrgency(today: string) {
  return (a: Bill, b: Bill) => {
    const la = isOverdue(a, today) ? 0 : 1;
    const lb = isOverdue(b, today) ? 0 : 1;
    if (la !== lb) return la - lb;
    return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
  };
}

const left = (b: Bill) => Math.max(remainingCents(b) ?? 0, 0);
const sumLeft = (bills: Bill[]) => bills.reduce((t, b) => t + left(b), 0);

/** Contas pendentes do mês agrupadas por semana (pelo vencimento). */
function weeksOf(month: string, bills: Bill[], today: string) {
  const ym = month.slice(0, 7);
  const lastDay = new Date(
    Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0),
  ).getUTCDate();
  const ranges = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, lastDay],
  ];
  const weeks = ranges.map(([a, b]) => ({
    label: `${a}–${b}`,
    from: a,
    to: b,
    cents: 0,
    current: false,
  }));
  let outside = 0;
  for (const bill of bills) {
    if (!bill.dueDate || bill.dueDate.slice(0, 7) !== ym) {
      outside += left(bill);
      continue;
    }
    const d = +bill.dueDate.slice(8, 10);
    const w = weeks.find((x) => d >= x.from && d <= x.to)!;
    w.cents += left(bill);
  }
  if (today.slice(0, 7) === ym) {
    const d = +today.slice(8, 10);
    weeks.forEach((w) => (w.current = d >= w.from && d <= w.to));
  }
  const max = Math.max(...weeks.map((w) => w.cents), 1);
  return {
    weeks: weeks.map((w) => ({
      ...w,
      pct: w.cents ? Math.max((w.cents / max) * 100, 3) : 0,
    })),
    outside,
  };
}

async function Home({
  searchParams,
}: {
  searchParams: PageProps<"/painel">["searchParams"];
}) {
  const ctx = await loadContext(searchParams);
  const { month, today, household, user } = ctx;
  const { start, end } = monthRange(month);
  const ym = month.slice(0, 7);

  const [monthBills, openBills, monthEntries, seenInBank, accounts] =
    await Promise.all([
      getBillsForMonth(month, null),
      getOpenBills(null),
      getBusinessEntries(start, end),
      getPaymentSuggestions(
        today,
        household.members.map((m) => m.name),
      ).catch(() => []),
      getBankAccounts().catch(() => []),
    ]);
  // Cartões sem fatura neste mês: "aguardando fatura", sem valor e fora do total.
  const awaiting = awaitingCardBills(accounts, monthBills, month, today);
  const awaitingLast = awaiting.reduce((t, a) => t + (a.lastCents ?? 0), 0);

  const s = monthSummary(monthBills, monthEntries);
  const upToMonth = openBills.filter((b) => b.referenceMonth <= month);
  // faturas de cartão ficam fixadas no topo; dentro de cada grupo, a ordem de urgência
  const cardFirst = (a: Bill, b: Bill) =>
    Number(isCardBill(b)) - Number(isCardBill(a));
  const urgency = byUrgency(today);
  const toPay = upToMonth
    .filter((b) => b.direction === "payable")
    .sort((a, b) => cardFirst(a, b) || urgency(a, b));
  const entries = monthBills
    .filter((b) => b.direction === "receivable" && b.status !== "canceled")
    .sort((a, b) => (b.amountCents ?? 0) - (a.amountCents ?? 0));
  const paid = monthBills
    .filter((b) => b.direction === "payable" && b.status === "paid")
    .sort(cardFirst);
  // Faturas de cartão já informadas para o mês seguinte: aparecem como prévia, fora do total deste mês.
  const nextYm = shiftMonth(month, 1);
  const nextCards = openBills
    .filter(
      (b) =>
        isCardBill(b) &&
        b.referenceMonth.slice(0, 7) === nextYm &&
        b.status !== "paid" &&
        b.status !== "canceled",
    )
    .sort((a, b) => ((a.dueDate ?? "9") < (b.dueDate ?? "9") ? -1 : 1));
  const lateCount = toPay.filter((b) => isOverdue(b, today)).length;
  const soonCount = toPay.length - lateCount;
  const { weeks, outside } = weeksOf(month, toPay, today);
  const showWeeks = weeks.some((w) => w.cents > 0);
  const hasCurrent = weeks.some((w) => w.current);

  const me = household.members.find((m) => m.userId === user.id);
  const myName = me?.name ?? "";
  const firstName = myName === "Sem nome" ? "" : myName.split(" ")[0];
  const positive = s.result >= 0;
  const room = dailyRoom(s, today, month);
  const paidPct =
    s.outTotal > 0 ? Math.round((s.outDone / s.outTotal) * 100) : null;
  const R = 33;
  const C = 2 * Math.PI * R;

  return (
    <div className="space-y-6">
      {/* Topo: quem e qual mês */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/ajustes"
          transitionTypes={["nav-forward"]}
          aria-label="Ajustes e foto"
          className="press rounded-[12px]"
        >
          <Avatar url={me?.avatarUrl ?? null} size={44} />
        </Link>
        <div className="flex items-center gap-2">
          <nav
            aria-label="Mês"
            className="flex gap-1 rounded-full border border-veil/[0.08] bg-veil/[0.05] p-1"
          >
            <Link
              href={`/painel?mes=${shiftMonth(month, -1)}`}
              transitionTypes={["nav-back"]}
              className="press relative rounded-full px-3 py-2 text-[13px] text-muted hover:text-ink"
            >
              {shortMonth(shiftMonth(month, -1))}
              <LinkPending />
            </Link>
            <span
              aria-current="page"
              className="rounded-full bg-ink px-3.5 py-2 text-[13px] font-semibold text-paper"
            >
              {shortMonth(ym)}
            </span>
            <Link
              href={`/painel?mes=${shiftMonth(month, 1)}`}
              transitionTypes={["nav-forward"]}
              className="press relative rounded-full px-3 py-2 text-[13px] text-muted hover:text-ink"
            >
              {shortMonth(shiftMonth(month, 1))}
              <LinkPending />
            </Link>
          </nav>
          <ThemeToggle />
        </div>
      </div>

      <div className="rise flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] text-muted">
            Olá{firstName ? `, ${firstName}` : ""}
          </p>
          <h1 className="mt-0.5 text-[30px] font-semibold capitalize leading-tight tracking-tight">
            {monthLabel(month)}{" "}
            <span className="text-muted">{month.slice(0, 4)}</span>
          </h1>
        </div>
        <HideValuesToggle />
      </div>

      {/* Cartão principal */}
      <section
        className="hero-card rise rounded-[28px] p-5"
        style={{ "--d": "40ms" } as React.CSSProperties}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] text-soft">
              {positive ? "Sobra no mês" : "Falta no mês"}
            </p>
            <AnimatedMoney
              cents={Math.abs(s.result)}
              className="money mt-1.5 block text-[34px] font-semibold leading-none sm:text-[38px]"
            />
            {s.inTotal > s.inDone && (
              <p className="mt-1.5 text-[11px] text-muted">
                se todas as entradas do mês caírem
              </p>
            )}
            {/* Só a boa notícia do dia a dia; o "faltam" fica com o "Faltam pagar" das semanas (um número só). */}
            {room && room.leftCents > 0 && (
              <p className="mt-2.5 text-xs text-soft">
                {room.leftCents > 0 ? (
                  <>
                    Hoje dá{" "}
                    <span className="money font-semibold text-ink">
                      {formatBRL(room.perDayCents)}
                    </span>{" "}
                    por dia até dia {Number(today.slice(8, 10)) + room.days - 1}
                    , com o que já entrou
                  </>
                ) : (
                  <>
                    Hoje, com o que já entrou, faltam{" "}
                    <span className="money font-semibold text-ink">
                      {formatBRL(-room.leftCents)}
                    </span>{" "}
                    para as contas do mês
                  </>
                )}
              </p>
            )}
            {awaiting.length > 0 && (
              <p className="mt-2.5 text-xs text-soon-ink">
                {awaiting.length === 1
                  ? `Falta a fatura do ${awaiting[0].bank}`
                  : `Faltam as faturas de ${awaiting
                      .map((a) => a.bank)
                      .join(", ")
                      .replace(/, ([^,]*)$/, " e $1")}`}
                , que não {awaiting.length === 1 ? "está" : "estão"} no total
                {awaitingLast > 0 && (
                  <>
                    {" "}
                    (últimas:{" "}
                    <span className="money">{formatBRL(awaitingLast)}</span>)
                  </>
                )}
                .
              </p>
            )}
            {s.unknownOut + s.unknownIn > 0 && (
              <p className="mt-2.5 text-xs text-muted">
                {s.unknownOut + s.unknownIn}{" "}
                {s.unknownOut + s.unknownIn === 1
                  ? "conta sem valor fica"
                  : "contas sem valor ficam"}{" "}
                de fora
              </p>
            )}
          </div>
          {paidPct !== null && (
            <div
              className="relative h-[78px] w-[78px] shrink-0"
              role="img"
              aria-label={`${paidPct}% das contas do mês já pagas`}
            >
              <Replay>
                <svg
                  width="78"
                  height="78"
                  viewBox="0 0 78 78"
                  aria-hidden="true"
                >
                  <circle
                    cx="39"
                    cy="39"
                    r={R}
                    fill="none"
                    stroke="var(--color-veil)"
                    strokeOpacity="0.1"
                    strokeWidth="6"
                  />
                  <circle
                    cx="39"
                    cy="39"
                    r={R}
                    fill="none"
                    stroke="var(--color-paid)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={`${(C * paidPct) / 100} ${C}`}
                    transform="rotate(-90 39 39)"
                    className="ring-draw"
                  />
                </svg>
              </Replay>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <AnimatedMoney
                  cents={paidPct}
                  format="pct"
                  className="num text-[17px] font-semibold"
                />
                <span className="text-[10px] text-soft">pago</span>
              </div>
            </div>
          )}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <a
            href="#entradas"
            className="press rounded-[18px] border border-veil/[0.08] bg-veil/[0.06] p-3.5"
          >
            <p className="flex items-center gap-1.5 text-xs text-soft">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14m0 0l-6-6m6 6l6-6" />
              </svg>
              Entra
            </p>
            <AnimatedMoney
              cents={s.inTotal}
              className="money mt-2 block whitespace-nowrap text-[17px] font-semibold"
            />
            <p className="mt-1 text-[11px] text-muted">
              {entries.length} {entries.length === 1 ? "entrada" : "entradas"}
            </p>
          </a>
          <a
            href="#contas"
            className="press rounded-[18px] border border-veil/[0.08] bg-veil/[0.06] p-3.5"
          >
            <p className="flex items-center gap-1.5 text-xs text-soft">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 19V5m0 0l-6 6m6-6l6 6" />
              </svg>
              Sai
            </p>
            <AnimatedMoney
              cents={s.outTotal}
              className="money mt-2 block whitespace-nowrap text-[17px] font-semibold"
            />
            <p className="mt-1 truncate text-[11px] text-muted">
              já pago <span className="money">{formatBRL(s.outDone)}</span>
            </p>
          </a>
        </div>
      </section>

      {/* Pagamentos que o banco já mostra: confirmar com um toque */}
      {seenInBank.length > 0 && (
        <Link
          href="/contas/conferir"
          transitionTypes={["nav-forward"]}
          className="press rise relative flex items-center gap-3 overflow-hidden rounded-[20px] border border-paid/25 bg-paid-soft px-4 py-3.5"
          style={{ "--d": "50ms" } as React.CSSProperties}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paid/20 text-paid-ink">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              {seenInBank.length}{" "}
              {seenInBank.length === 1
                ? "pagamento visto no banco"
                : "pagamentos vistos no banco"}
            </span>
            <span className="block text-xs text-soft">
              Confirme para marcar as contas sem digitar
            </span>
          </span>
          <span className="text-sm font-semibold text-paid-ink">
            Conferir ›
          </span>
          <LinkPending />
        </Link>
      )}

      {/* Aviso: contas sem valor deixam o resumo menor do que é */}
      {s.unknownOut + s.unknownIn > 0 && (
        <Link
          href={`/contas/valores?mes=${ym}`}
          transitionTypes={["nav-forward"]}
          className="press rise relative flex items-center gap-3 overflow-hidden rounded-[20px] border border-soon/25 bg-soon-soft px-4 py-3.5"
          style={{ "--d": "60ms" } as React.CSSProperties}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soon/20 text-soon-ink">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 8v5M12 16.5v.5M10.3 3.9L2.6 17.5A2 2 0 004.3 20.5h15.4a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              {s.unknownOut + s.unknownIn}{" "}
              {s.unknownOut + s.unknownIn === 1
                ? "conta sem valor"
                : "contas sem valor"}
            </span>
            <span className="block text-xs text-soft">
              Preencha para o “falta no mês” ficar certo
            </span>
          </span>
          <span className="text-sm font-semibold text-soon-ink">
            Preencher ›
          </span>
          <LinkPending />
        </Link>
      )}

      {/* Atalhos */}
      <div
        className="rise grid grid-cols-2 gap-2.5"
        style={{ "--d": "80ms" } as React.CSSProperties}
      >
        <Link
          href={`/contas/nova?mes=${ym}&tipo=receber`}
          transitionTypes={["nav-forward"]}
          className="press flex h-14 items-center justify-center gap-2 rounded-[18px] bg-ink font-semibold text-paper"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14m0 0l-6-6m6 6l6-6" />
          </svg>
          Lançar entrada
        </Link>
        <Link
          href={`/contas/nova?mes=${ym}&tipo=pagar`}
          transitionTypes={["nav-forward"]}
          className="press flex h-14 items-center justify-center gap-2 rounded-[18px] border border-veil/10 bg-veil/[0.05] font-semibold"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 19V5m0 0l-6 6m6-6l6 6" />
          </svg>
          Lançar conta
        </Link>
      </div>

      {/* Entradas em cartões */}
      <section
        id="entradas"
        className="rise scroll-mt-6"
        style={{ "--d": "120ms" } as React.CSSProperties}
      >
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Entradas</h2>
          <span className="money text-sm text-soft">
            {formatBRL(s.inTotal)}
          </span>
        </div>
        <div className="no-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6">
          {entries.map((b, i) => (
            <Link
              key={b.id}
              href={`/contas/${b.id}`}
              transitionTypes={["nav-forward"]}
              className={`press flex h-32 w-[150px] shrink-0 snap-start flex-col justify-between rounded-[22px] border p-3.5 ${
                i === 0
                  ? "border-veil/[0.12] bg-gradient-to-br from-raise-from to-raise-to"
                  : "border-veil/[0.09] bg-veil/[0.05]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i === 0 ? "bg-ink text-paper" : "bg-veil/[0.12]"}`}
                >
                  {b.description.charAt(0).toUpperCase()}
                </span>
                <span className="truncate text-[13px] font-medium">
                  {b.description}
                </span>
              </span>
              <span>
                <span className="money block text-lg font-semibold">
                  {b.amountCents === null
                    ? "a informar"
                    : formatBRL(b.amountCents)}
                </span>
                <span className="mt-0.5 block text-[11px] text-soft">
                  {[
                    b.dueDate
                      ? `dia ${shortDate(b.dueDate).slice(0, 2)}`
                      : null,
                    b.recurringRuleId ? "todo mês" : "neste mês",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </Link>
          ))}
          <Link
            href={`/contas/nova?mes=${ym}&tipo=receber`}
            transitionTypes={["nav-forward"]}
            className="press flex h-32 w-[110px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[22px] border border-dashed border-veil/20 text-[13px] text-soft"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-veil/[0.08] text-lg text-ink">
              +
            </span>
            Nova entrada
          </Link>
        </div>
      </section>

      {/* Contas por semana */}
      {showWeeks && (
        <section
          className="rise rounded-[26px] border border-veil/[0.08] bg-veil/[0.04] p-5"
          style={{ "--d": "160ms" } as React.CSSProperties}
        >
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Contas por semana</h2>
            <span className="text-xs text-muted">pendentes</span>
          </div>
          <div className="mt-8 grid h-[176px] grid-cols-4 items-end">
            {weeks.map((w) => (
              <div
                key={w.label}
                className="relative flex flex-col items-center gap-2"
                title={`${w.label}: ${formatBRL(w.cents)}`}
              >
                {(hasCurrent ? w.current : w.pct === 100) && w.cents > 0 && (
                  <span className="money absolute -top-7 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-paper">
                    {formatBRL(w.cents)}
                  </span>
                )}
                <div
                  className="flex h-[140px] w-3.5 items-end rounded-full bg-veil/[0.07]"
                  role="img"
                  aria-label={`Dias ${w.label}: ${formatBRL(w.cents)}`}
                >
                  <Replay>
                    <div
                      className={`grow-y w-3.5 rounded-full ${w.current ? "bg-ink" : "bg-chart-out"}`}
                      style={{ height: `${w.pct}%` }}
                    />
                  </Replay>
                </div>
                <span
                  className={`text-[11px] ${w.current ? "font-semibold text-ink" : "text-muted"}`}
                >
                  {w.label}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3.5 text-xs text-muted">
            Faltam pagar{" "}
            <span className="money">{formatBRL(sumLeft(toPay))}</span>
            {outside > 0 && (
              <>
                {" "}
                · <span className="money">{formatBRL(outside)}</span> sem data
                ou de meses anteriores
              </>
            )}
          </p>
        </section>
      )}

      {/* Contas */}
      <section
        id="contas"
        className="rise scroll-mt-6"
        style={{ "--d": "200ms" } as React.CSSProperties}
      >
        <BillTabs
          pendingCount={toPay.length}
          paidCount={paid.length}
          legend={
            <div className="flex flex-wrap gap-2">
              {lateCount > 0 && (
                <Link
                  href="/contas/vencidas"
                  className="press flex items-center gap-1.5 rounded-full bg-late-soft px-2.5 py-1.5 text-xs font-medium text-late-ink"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-late" />
                  {lateCount} {lateCount === 1 ? "vencida" : "vencidas"} ·
                  conferir ›
                </Link>
              )}
              {soonCount > 0 && (
                <span className="flex items-center gap-1.5 rounded-full bg-soon-soft px-2.5 py-1.5 text-xs font-medium text-soon-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-soon" />
                  {soonCount} a vencer
                </span>
              )}
              {paid.length > 0 && (
                <span className="flex items-center gap-1.5 rounded-full bg-paid-soft px-2.5 py-1.5 text-xs font-medium text-paid-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-paid" />
                  {paid.length} {paid.length === 1 ? "paga" : "pagas"}
                </span>
              )}
            </div>
          }
          pending={
            toPay.length ||
            nextCards.length ||
            awaiting.length ||
            paid.some(isCardBill) ? (
              <GroupedBills
                bills={toPay}
                today={today}
                awaiting={awaiting}
                pinnedPaid={paid.filter(isCardBill)}
                next={{ ym: nextYm, bills: nextCards }}
              />
            ) : (
              <p className="rounded-[20px] border border-veil/[0.07] py-8 text-center text-sm text-muted">
                Nenhuma conta pendente.
              </p>
            )
          }
          paid={
            paid.length ? (
              <GroupedBills bills={paid} today={today} />
            ) : (
              <p className="rounded-[20px] border border-veil/[0.07] py-8 text-center text-sm text-muted">
                Nenhuma conta paga neste mês.
              </p>
            )
          }
        />
        <Link
          href={`/contas/nova?mes=${ym}&tipo=pagar`}
          transitionTypes={["nav-forward"]}
          className="press mt-3 flex h-12 items-center justify-center rounded-2xl border border-dashed border-veil/20 text-sm font-medium text-soft"
        >
          + Adicionar conta
        </Link>
      </section>
    </div>
  );
}

/** Faturas de cartão primeiro (fixadas), depois as outras contas. Títulos só quando há os dois grupos. */
function GroupedBills({
  bills,
  today,
  pinnedPaid = [],
  awaiting = [],
  next,
}: {
  bills: Bill[];
  today: string;
  /** Faturas de cartão já pagas no mês: ficam fixadas junto das outras (não contam como pendentes). */
  pinnedPaid?: Bill[];
  /** Cartões sem fatura neste mês: "aguardando fatura" (sem valor, fora do total). */
  awaiting?: AwaitingBill[];
  /** Faturas de cartão do mês seguinte (só prévia: não entram no total deste mês). */
  next?: { ym: string; bills: Bill[] };
}) {
  const cards = [...bills.filter(isCardBill), ...pinnedPaid];
  const rest = bills.filter((b) => !isCardBill(b));
  const ahead = next?.bills ?? [];
  const both =
    (cards.length > 0 || ahead.length > 0 || awaiting.length > 0) &&
    rest.length > 0;
  const head = (t: string) => (
    <li className="px-1 pt-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
      {t}
    </li>
  );
  return (
    <ul className="stagger space-y-2">
      {both &&
        head(cards.length === 1 ? "Fatura de cartão" : "Faturas de cartão")}
      {bills.filter(isCardBill).map((b) => (
        <BillItem key={b.id} bill={b} today={today} />
      ))}
      {awaiting.map((a) => (
        <li key={a.cardId}>
          <Link
            href={`/cartoes/${a.cardId}/atualizar`}
            className="press flex items-center gap-3.5 rounded-[22px] border border-dashed border-veil/[0.14] px-4 py-3.5"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-veil/[0.06] text-muted">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
                <path d="M3 10h18M7 15h3" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-medium">
                {a.bank}
              </span>
              <span className="block text-sm text-soon-ink">
                aguardando fatura
                {a.dueDate ? ` · vence ${shortDate(a.dueDate)}` : ""}
              </span>
            </span>
            {a.lastCents !== null && (
              <span className="shrink-0 text-right text-xs text-muted">
                última
                <span className="money block text-[15px] font-semibold text-soft">
                  {formatBRL(a.lastCents)}
                </span>
              </span>
            )}
          </Link>
        </li>
      ))}
      {pinnedPaid.map((b) => (
        <BillItem key={b.id} bill={b} today={today} />
      ))}
      {next && ahead.length > 0 && (
        <li>
          <Link
            href={`/painel?mes=${next.ym}`}
            className="press block rounded-[20px] border border-dashed border-veil/[0.12] px-4 py-3"
          >
            <span className="flex items-center justify-between gap-3 text-xs text-muted">
              <span>
                Em {monthLabel(`${next.ym}-01`)} · não entra no total deste mês
              </span>
              <span aria-hidden="true">›</span>
            </span>
            {ahead.map((b) => (
              <span
                key={b.id}
                className="mt-1.5 flex items-center justify-between gap-3 text-[15px]"
              >
                <span className="min-w-0 truncate">
                  {b.cardBank ?? b.description}
                  {b.dueDate && (
                    <span className="text-muted">
                      {" "}
                      · vence {shortDate(b.dueDate)}
                    </span>
                  )}
                </span>
                <span className="money shrink-0 font-semibold">
                  {b.amountCents === null
                    ? "a informar"
                    : formatBRL(b.amountCents)}
                </span>
              </span>
            ))}
          </Link>
        </li>
      )}
      {both && head("Outras contas")}
      {rest.map((b) => (
        <BillItem key={b.id} bill={b} today={today} />
      ))}
    </ul>
  );
}
