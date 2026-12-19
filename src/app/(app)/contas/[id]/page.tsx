import type { Metadata } from "next";
import Link from "next/link";
import { PageTransition } from "@/components/motion/page-transition";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BillForm } from "@/components/finance/bill-form";
import { PayForm } from "@/components/finance/pay-form";
import { Card, SubmitButton } from "@/components/ui";
import { isOpen, remainingCents } from "@/lib/finance/calc";
import { getBill, getCategoriesFor, getEnvironments } from "@/lib/finance/data";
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
        <Link href="/painel" transitionTypes={["nav-back"]} className="text-sm font-medium text-brand">
          ← Início
        </Link>
        <Suspense fallback={<div className="mt-5 h-96 animate-pulse rounded-2xl bg-line/50" />}>
          <BillDetail params={params} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function BillDetail({ params }: { params: PageProps<"/contas/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  const [bill, household, environments, expense, income] = await Promise.all([
    getBill(id),
    getHousehold(user.id),
    getEnvironments(),
    getCategoriesFor("expense"),
    getCategoriesFor("income"),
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

  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{bill.description}</h1>
        {isOpen(bill) && <PayForm billId={bill.id} remainingCents={rest} receivable={bill.direction === "receivable"} today={today} />}
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">Pagamentos registrados</h2>
        {payments?.length ? (
          <ul className="divide-y divide-line text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span>
                  {shortDate(p.paid_on)} {p.note && <span className="text-muted">· {p.note}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <span className="money font-medium">{formatBRL(Number(p.amount_cents))}</span>
                  <form action={deletePayment.bind(null, p.id)}>
                    <button className="text-xs text-muted hover:text-coral">Desfazer</button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            {bill.status === "paid" ? "Marcada como paga, sem data de pagamento registrada." : "Nenhum pagamento ainda."}
          </p>
        )}
        {rest !== null && rest > 0 && bill.paidCents > 0 && (
          <p className="money mt-2 text-sm text-coral">Falta {formatBRL(rest)}</p>
        )}
      </Card>

      <Card>
        <BillForm
          householdId={household.id}
          environments={environments}
          expenseCategories={expense}
          incomeCategories={income}
          bill={bill}
          defaultMonth={bill.referenceMonth.slice(0, 7)}
        />
      </Card>

      <form action={deleteBill.bind(null, bill.id)} className="text-center">
        <SubmitButton variant="danger" pendingText="Excluindo…">
          Excluir conta
        </SubmitButton>
      </form>
    </div>
  );
}
