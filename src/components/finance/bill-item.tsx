"use client";

import Link from "next/link";
import { useState } from "react";
import { removeBill } from "@/app/(app)/contas/actions";
import type { Bill } from "@/lib/finance/calc";
import { isOpen, isOverdue, remainingCents } from "@/lib/finance/calc";
import { formatBRL } from "@/lib/money";
import { shortDate } from "@/lib/dates";
import { PayPanel } from "./pay-form";

/** Linha simples da tela inicial: nome, vencimento, valor, Pagar/Receber e menu (editar/remover). */
export function BillItem({ bill, today }: { bill: Bill; today: string }) {
  const [paying, setPaying] = useState(false);
  const receivable = bill.direction === "receivable";
  const rest = remainingCents(bill);
  const open = isOpen(bill);
  const late = isOverdue(bill, today);

  const when = receivable
    ? [bill.dueDate ? `dia ${shortDate(bill.dueDate)}` : null, bill.recurringRuleId ? "todo mês" : null].filter(Boolean).join(" · ") || "entrada"
    : bill.status === "paid"
      ? "pago"
      : late
        ? `venceu ${shortDate(bill.dueDate!)}`
        : bill.dueDate
          ? `vence ${shortDate(bill.dueDate)}`
          : "sem data";

  // cor só para a situação: vencida (vermelho), a vencer (laranja), paga (verde)
  const tone = receivable
    ? { icon: "bg-white/[0.08] text-ink", text: "text-muted" }
    : bill.status === "paid"
      ? { icon: "bg-paid-soft text-paid-ink", text: "text-paid-ink" }
      : late
        ? { icon: "bg-late-soft text-late-ink", text: "text-late-ink" }
        : open
          ? { icon: "bg-soon-soft text-soon-ink", text: "text-soon-ink" }
          : { icon: "bg-field text-muted", text: "text-muted" };

  return (
    <li className="rounded-[20px] border border-white/[0.07] bg-white/[0.04] px-3.5 py-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone.icon}`}>
          {bill.status === "paid" && !receivable ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <path d={receivable ? "M12 5v14m0 0l-6-6m6 6l6-6" : "M12 19V5m0 0l-6 6m6-6l6 6"} />
            </svg>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <Link href={`/contas/${bill.id}`} transitionTypes={["nav-forward"]} className="line-clamp-2 break-words font-medium leading-snug">
            {bill.description}
          </Link>
          <p className={`mt-0.5 text-xs ${tone.text}`}>
            {when}
            {bill.installmentNumber && bill.installmentTotal ? ` · ${bill.installmentNumber}/${bill.installmentTotal}` : ""}
            {bill.status === "renegotiating" ? " · renegociar" : ""}
          </p>
        </div>
        <div className="text-right">
          <p className={`money whitespace-nowrap text-sm font-semibold ${bill.amountCents === null ? "font-normal text-muted" : receivable ? "text-ink" : bill.status === "paid" ? "text-muted" : ""}`}>
            {bill.amountCents === null
              ? bill.status === "paid"
                ? "sem valor"
                : "a informar"
              : `${receivable ? "+ " : ""}${formatBRL(!receivable && open && rest !== null ? rest : bill.amountCents)}`}
          </p>
          {!receivable && open && bill.paidCents > 0 && <p className="text-[11px] text-muted">parcial</p>}
        </div>
        {open && !receivable && (
          <button
            type="button"
            onClick={() => setPaying((v) => !v)}
            className={`press rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              paying ? "bg-ink text-paper" : "bg-white/10 text-ink hover:bg-white/15"
            }`}
          >
            Pagar
          </button>
        )}
        <details className="relative">
          <summary className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full text-muted hover:bg-field [&::-webkit-details-marker]:hidden" aria-label="Mais opções">
            ⋯
          </summary>
          <div className="popover absolute right-0 z-20 mt-1 w-36 origin-top-right overflow-hidden rounded-xl border border-line bg-card py-1 text-sm shadow-xl">
            <Link href={`/contas/${bill.id}`} transitionTypes={["nav-forward"]} className="block px-3 py-2 hover:bg-field">
              Editar
            </Link>
            <form
              action={removeBill.bind(null, bill.id)}
              onSubmit={(e) => {
                if (!confirm(`Remover "${bill.description}"?`)) e.preventDefault();
              }}
            >
              <button className="w-full px-3 py-2 text-left text-late-ink hover:bg-field">Remover</button>
            </form>
          </div>
        </details>
      </div>
      {paying && !receivable && (
        <div className="rise">
          <PayPanel billId={bill.id} remainingCents={rest} receivable={receivable} today={today} onClose={() => setPaying(false)} />
        </div>
      )}
    </li>
  );
}
