import type { Metadata } from "next";
import Link from "next/link";
import { PageTransition } from "@/components/motion/page-transition";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BillForm } from "@/components/finance/bill-form";
import { PayForm } from "@/components/finance/pay-form";
import { Card } from "@/components/ui";
import { ConfirmSubmit } from "@/components/confirm-submit";
import {
  isCardBill,
  isOpen,
  isOverdue,
  remainingCents,
} from "@/lib/finance/calc";
import { bankColor, billBank } from "@/lib/finance/bank-colors";
import { cardTheme } from "@/lib/finance/banks";
import {
  getBill,
  getCardBanks,
  getCategoriesFor,
  getEnvironments,
} from "@/lib/finance/data";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { deleteBill, deletePayment } from "../actions";

export const metadata: Metadata = { title: "Conta" };

export default function BillPage({ params }: PageProps<"/contas/[id]">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Link
          href="/painel"
          transitionTypes={["nav-back"]}
          className="text-sm font-medium text-brand"
        >
          ← Início
        </Link>
        <Suspense
          fallback={
            <div className="mt-5 h-96 animate-pulse rounded-2xl bg-line/50" />
          }
        >
          <BillDetail params={params} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function BillDetail({
  params,
}: {
  params: PageProps<"/contas/[id]">["params"];
}) {
  const { id } = await params;
  const user = await requireUser();
  const [bill, household, environments, expense, income, cardBanks] =
    await Promise.all([
      getBill(id),
      getHousehold(user.id),
      getEnvironments(),
      getCategoriesFor("expense"),
      getCategoriesFor("income"),
      getCardBanks(),
    ]);
  if (!bill || !household) notFound();

  const supabase = await createClient();
  const { data: payments } = await supabase
    .from("bill_payments")
    .select("id, amount_cents, paid_on, note")
    .eq("bill_id", id)
    .order("paid_on");
  const today = todayISO();
  const rest = remainingCents(bill);

  const receivable = bill.direction === "receivable";
  const late = !receivable && isOverdue(bill, today);
  const status = receivable
    ? {
        label: bill.recurringRuleId ? "Entrada · todo mês" : "Entrada",
        cls: "bg-veil/10 text-ink",
      }
    : bill.status === "paid"
      ? { label: "Paga", cls: "bg-paid-soft text-paid-ink" }
      : bill.status === "canceled"
        ? { label: "Cancelada", cls: "bg-veil/10 text-muted" }
        : late
          ? { label: "Vencida", cls: "bg-late-soft text-late-ink" }
          : bill.status === "renegotiating"
            ? { label: "Renegociar", cls: "bg-soon-soft text-soon-ink" }
            : { label: "A vencer", cls: "bg-soon-soft text-soon-ink" };
  const details = [
    bill.dueDate
      ? `${receivable ? "dia" : late ? "venceu" : "vence"} ${shortDate(bill.dueDate)}`
      : "sem data",
    bill.installmentNumber && bill.installmentTotal
      ? `parcela ${bill.installmentNumber}/${bill.installmentTotal}`
      : null,
  ].filter(Boolean);

  // fatura de cartão: topo na cor do banco (só cor e nome; sem logo)
  const bankHex = isCardBill(bill) ? bankColor(billBank(bill)) : null;
  const theme = bankHex ? cardTheme(bankHex) : null;
  const soft = theme
    ? theme.ink === "#ffffff"
      ? "rgb(255 255 255 / 0.78)"
      : "rgb(11 11 12 / 0.7)"
    : undefined;

  return (
    <div className="mt-3 space-y-4">
      <section
        className={`rise rounded-[26px] p-5 ${theme ? "" : "hero-card"}`}
        style={
          theme
            ? {
                background: theme.background,
                color: theme.ink,
                boxShadow: `0 16px 36px ${theme.shadow}`,
              }
            : undefined
        }
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${status.cls}`}
            >
              {status.label}
            </span>
            <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight">
              {bill.description}
            </h1>
            <p
              className="mt-1 text-sm text-muted"
              style={soft ? { color: soft } : undefined}
            >
              {details.join(" · ")}
            </p>
          </div>
          {!receivable && isOpen(bill) && (
            <PayForm
              billId={bill.id}
              remainingCents={rest}
              receivable={false}
              today={today}
            />
          )}
        </div>
        <p className="money mt-4 text-[32px] font-semibold leading-none">
          {bill.amountCents === null ? (
            <span
              className="text-2xl text-muted"
              style={soft ? { color: soft } : undefined}
            >
              valor a informar
            </span>
          ) : (
            `${receivable ? "+ " : ""}${formatBRL(bill.amountCents)}`
          )}
        </p>
        {!receivable && rest !== null && rest > 0 && bill.paidCents > 0 && (
          <p className="money mt-2 text-sm text-soon-ink">
            Pago {formatBRL(bill.paidCents)} · falta {formatBRL(rest)}
          </p>
        )}
      </section>

      {!receivable && (payments?.length ?? 0) > 0 && (
        <Card>
          <h2 className="mb-2 font-semibold">Pagamentos</h2>
          <ul className="divide-y divide-line text-sm">
            {payments!.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between py-2.5"
              >
                <span>
                  {shortDate(p.paid_on)}{" "}
                  {p.note && <span className="text-muted">· {p.note}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <span className="money font-medium">
                    {formatBRL(Number(p.amount_cents))}
                  </span>
                  <form action={deletePayment.bind(null, p.id)}>
                    <button className="press text-xs text-muted hover:text-ink">
                      Desfazer
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <BillForm
          householdId={household.id}
          environments={environments}
          expenseCategories={expense}
          incomeCategories={income}
          bill={bill}
          defaultMonth={bill.referenceMonth.slice(0, 7)}
          cardBanks={cardBanks}
          members={household.members.map((m) => ({
            id: m.userId,
            name: m.name,
          }))}
          meId={user.id}
        />
      </Card>

      <form action={deleteBill.bind(null, bill.id)} className="text-center">
        <ConfirmSubmit
          message={`Excluir "${bill.description}"? Isso não pode ser desfeito.`}
        >
          {receivable ? "Excluir entrada" : "Excluir conta"}
        </ConfirmSubmit>
      </form>
    </div>
  );
}
