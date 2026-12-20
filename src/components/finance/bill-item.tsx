"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { payFull, removeBill, undoPayment } from "@/app/(app)/contas/actions";
import { useToast } from "@/components/toast";
import type { Bill } from "@/lib/finance/calc";
import {
  isCardBill,
  isOpen,
  isOverdue,
  remainingCents,
} from "@/lib/finance/calc";
import { bankColor, billBank } from "@/lib/finance/bank-colors";
import { cardTheme } from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";
import { shortDate } from "@/lib/dates";
import { PayPanel } from "./pay-form";

/** Linha simples da tela inicial: nome, vencimento, valor, Pagar/Receber e menu (editar/remover). */
export function BillItem({ bill, today }: { bill: Bill; today: string }) {
  const [paying, setPaying] = useState(false);
  const [busy, startPay] = useTransition();
  const [done, setDone] = useState(false);
  const toast = useToast();
  const menu = useRef<HTMLDetailsElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuUp, setMenuUp] = useState(false);

  // Menu ⋯: abre para cima perto do rodapé e fecha ao tocar fora.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  // Um toque paga o que falta, com data de hoje. Sem valor informado, abre o painel para digitar.
  function quickPay() {
    if (paying) {
      setPaying(false);
      return;
    }
    if (bill.amountCents === null) {
      setPaying((v) => !v);
      return;
    }
    startPay(async () => {
      const res = await payFull(bill.id);
      if (res.error || !res.paymentId) {
        toast.show({
          message: res.error ?? "Não foi possível pagar.",
          tone: "error",
        });
        return;
      }
      setDone(true);
      const id = res.paymentId;
      toast.show({
        message: `${bill.description} paga · ${formatBRL(res.paidCents ?? 0)}`,
        actionLabel: "Desfazer",
        onAction: () => {
          void undoPayment(id).then(() =>
            toast.show({ message: "Pagamento desfeito." }),
          );
        },
      });
    });
  }
  const receivable = bill.direction === "receivable";
  const rest = remainingCents(bill);
  const open = isOpen(bill);
  const late = isOverdue(bill, today);

  const when = receivable
    ? [
        bill.dueDate ? `dia ${shortDate(bill.dueDate)}` : null,
        bill.recurringRuleId ? "todo mês" : null,
      ]
        .filter(Boolean)
        .join(" · ") || "entrada"
    : bill.status === "paid"
      ? "pago"
      : late
        ? `venceu ${shortDate(bill.dueDate!)}`
        : bill.dueDate
          ? `vence ${shortDate(bill.dueDate)}`
          : "sem data";

  // cor só para a situação: vencida (vermelho), a vencer (laranja), paga (verde)
  const tone = receivable
    ? { icon: "bg-veil/[0.08] text-ink", text: "text-muted" }
    : bill.status === "paid"
      ? { icon: "bg-paid-soft text-paid-ink", text: "text-paid-ink" }
      : late
        ? { icon: "bg-late-soft text-late-ink", text: "text-late-ink" }
        : open
          ? { icon: "bg-soon-soft text-soon-ink", text: "text-soon-ink" }
          : { icon: "bg-field text-muted", text: "text-muted" };

  // fatura de cartão: o círculo é a cor do banco (a situação fica no texto "venceu/vence")
  const bankHex = isCardBill(bill) ? bankColor(billBank(bill)) : null;
  const bankTheme = bankHex ? cardTheme(bankHex) : null;

  return (
    <li
      className={`relative rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] px-3.5 py-3 ${menuOpen ? "z-30" : ""}`}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${bankTheme ? "" : tone.icon}`}
          style={
            bankTheme
              ? { background: bankTheme.background, color: bankTheme.ink }
              : undefined
          }
        >
          {bill.status === "paid" && !receivable ? (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
          ) : (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {isCardBill(bill) ? (
                <>
                  <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
                  <path d="M3 10h18M7 15h3" />
                </>
              ) : (
                <path
                  d={
                    receivable
                      ? "M12 5v14m0 0l-6-6m6 6l6-6"
                      : "M12 19V5m0 0l-6 6m6-6l6 6"
                  }
                />
              )}
            </svg>
          )}
        </span>
        <div className="min-w-0 flex-1">
          {/* linha 1: nome inteiro numa linha + valor */}
          <div className="flex items-baseline justify-between gap-3">
            <Link
              href={`/contas/${bill.id}`}
              transitionTypes={["nav-forward"]}
              title={bill.description}
              className="min-w-0 truncate font-medium leading-snug"
            >
              {bill.description}
            </Link>
            <p
              className={`money shrink-0 whitespace-nowrap text-sm font-semibold ${bill.amountCents === null ? "font-normal text-muted" : receivable ? "text-ink" : bill.status === "paid" ? "text-muted" : ""}`}
            >
              {bill.amountCents === null
                ? bill.status === "paid"
                  ? "sem valor"
                  : "a informar"
                : `${receivable ? "+ " : ""}${formatBRL(!receivable && open && rest !== null ? rest : bill.amountCents)}`}
            </p>
          </div>
          {/* linha 2: situação + ações */}
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className={`min-w-0 truncate text-xs ${tone.text}`}>
              {when}
              {bill.installmentNumber && bill.installmentTotal
                ? ` · ${bill.installmentNumber}/${bill.installmentTotal}`
                : ""}
              {bill.status === "renegotiating" ? " · renegociar" : ""}
              {!receivable && open && bill.paidCents > 0 ? " · parcial" : ""}
            </p>
            <div className="-my-1 flex shrink-0 items-center gap-0.5">
              {open && !receivable && (
                <button
                  type="button"
                  onClick={quickPay}
                  disabled={busy || done}
                  aria-label={`Pagar ${bill.description}`}
                  className={`press relative min-w-[64px] rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    done
                      ? "bg-paid text-paper"
                      : paying
                        ? "bg-ink text-paper"
                        : "bg-veil/10 text-ink hover:bg-veil/15"
                  }`}
                >
                  {done ? (
                    <svg
                      className="pop-in mx-auto"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12l5 5 9-10" />
                    </svg>
                  ) : busy ? (
                    <svg
                      className="mx-auto animate-spin"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M20 12a8 8 0 11-8-8" />
                    </svg>
                  ) : (
                    "Pagar"
                  )}
                </button>
              )}
              <details
                ref={menu}
                className="relative"
                onToggle={(e) => {
                  const el = e.currentTarget;
                  if (el.open)
                    setMenuUp(
                      window.innerHeight - el.getBoundingClientRect().bottom <
                        240,
                    );
                  setMenuOpen(el.open);
                }}
              >
                <summary
                  className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full text-muted hover:bg-field [&::-webkit-details-marker]:hidden"
                  aria-label="Mais opções"
                >
                  ⋯
                </summary>
                <div
                  className={`popover absolute right-0 z-20 w-40 overflow-hidden rounded-xl border border-line bg-card py-1 text-sm shadow-xl ${
                    menuUp
                      ? "bottom-full mb-1 origin-bottom-right"
                      : "mt-1 origin-top-right"
                  }`}
                >
                  {open && !receivable && (
                    <button
                      type="button"
                      onClick={() => {
                        if (menu.current) menu.current.open = false;
                        setPaying(true);
                      }}
                      className="block w-full px-3 py-2 text-left hover:bg-field"
                    >
                      Pagar parte
                    </button>
                  )}
                  <Link
                    href={`/contas/${bill.id}`}
                    transitionTypes={["nav-forward"]}
                    className="block px-3 py-2 hover:bg-field"
                  >
                    Editar
                  </Link>
                  <form
                    action={removeBill.bind(null, bill.id)}
                    onSubmit={(e) => {
                      if (!confirm(`Remover "${bill.description}"?`))
                        e.preventDefault();
                    }}
                  >
                    <button className="w-full px-3 py-2 text-left text-late-ink hover:bg-field">
                      Remover
                    </button>
                  </form>
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>
      {paying && !receivable && (
        <div className="rise">
          <PayPanel
            billId={bill.id}
            remainingCents={rest}
            receivable={receivable}
            today={today}
            onClose={() => setPaying(false)}
          />
        </div>
      )}
    </li>
  );
}
