import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CardFace } from "@/components/finance/bank-card";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { getBankAccount, getBankTxs } from "@/lib/finance/bank-data";
import { addDays, billPayment, cardCycle, cardView, currentBill, installment, isUuid } from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";
import { TxRow, firstName } from "../parts";
import { CloseDayForm } from "./close-day-form";

export const metadata: Metadata = { title: "Cartão" };

export default function CardPage({ params }: PageProps<"/cartoes/[id]">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Link href="/cartoes" transitionTypes={["nav-back"]} className="text-[15px] text-soft">
          ‹ Cartões
        </Link>
        <Suspense fallback={<div className="mt-4 h-[210px] animate-pulse rounded-[22px] bg-card" />}>
          <CardDetail params={params} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function CardDetail({ params }: { params: PageProps<"/cartoes/[id]">["params"] }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");

  const raw = await getBankAccount(id);
  if (!raw || raw.kind !== "credit") notFound();
  const card = cardView(raw);
  const today = todayISO();
  const txs = await getBankTxs({ since: addDays(today, -62), accountIds: [card.id] });

  const owner = household.members.length > 1 ? firstName(household.members.find((m) => m.userId === card.ownerId)?.name ?? "") || null : null;
  const cycle = cardCycle(card, today);
  const paid = billPayment(card, txs);
  const bill = currentBill(card, txs, cycle);
  const since = cycle ? cycle.openedOn : addDays(today, -30);
  const buys = txs.filter((t) => t.direction === "out" && t.occurredOn >= since);
  const buysTotal = buys.reduce((s, t) => s + t.amountCents, 0);
  const ending = buys.filter((t) => {
    const p = installment(t.description);
    return p && p.n === p.of;
  }).length;

  return (
    <>
      <div className="rise mt-4" style={{ "--d": "30ms" } as React.CSSProperties}>
        <CardFace card={card} owner={owner} large />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Tile label={bill.fromPurchases ? "Fatura atual" : "Saldo no banco"} value={bill.cents === null ? "—" : formatBRL(bill.cents)} />
        <Tile label="Fecha" value={cycle ? shortDate(cycle.closesOn) : "—"} />
        <Tile label="Vence" value={cycle ? shortDate(cycle.dueOn) : "—"} />
      </div>

      <div className="mt-3 overflow-hidden rounded-[20px] border border-veil/[0.07] bg-veil/[0.04]">
        {cycle && (
          <Row label="Comprando hoje, paga em">
            <span className="money text-sm font-semibold">{shortDate(cycle.dueOn)}</span>
          </Row>
        )}
        {card.billCents !== null && (
          <Row label={`Última fatura · ${formatBRL(card.billCents)}`}>
            {paid ? (
              <span className="rounded-full bg-paid-soft px-2 py-0.5 text-xs font-semibold text-paid-ink">✓ paga {shortDate(paid.paidOn)}</span>
            ) : card.billDueDate ? (
              <span className="text-xs text-soft">vencimento {shortDate(card.billDueDate)}</span>
            ) : null}
          </Row>
        )}
        {cycle && ending > 0 && (
          <Row label="Parcelamentos que terminam nesta fatura">
            <span className="text-sm font-semibold">{ending}</span>
          </Row>
        )}
        <div className="px-3.5 py-3">
          <CloseDayForm accountId={card.id} closeDay={card.closeDay} />
          {!card.closeDay && <p className="mt-2 text-xs text-muted">O banco não manda essa data. Veja no app do banco e preencha uma vez.</p>}
        </div>
      </div>

      <section className="mt-6">
        <h2 className="mb-2 px-1 text-[17px] font-semibold">{cycle ? "Compras desta fatura" : "Compras dos últimos 30 dias"}</h2>
        {buys.length ? (
          <>
            <ul className="space-y-1">
              {buys.map((t) => (
                <TxRow key={t.id} tx={t} owner={null} showAccount={false} />
              ))}
            </ul>
            <p className="mt-2.5 flex justify-between px-1 text-[13px] text-soft">
              <span>Total</span>
              <span className="money font-semibold text-ink">{formatBRL(buysTotal)}</span>
            </p>
          </>
        ) : (
          <p className="rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] px-4 py-5 text-sm text-muted">Nenhuma compra nesse período.</p>
        )}
      </section>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] bg-veil/[0.05] p-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="money mt-1 text-base font-semibold">{value}</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-veil/[0.06] px-3.5 py-3">
      <span className="text-[13px] text-soft">{label}</span>
      {children}
    </div>
  );
}
