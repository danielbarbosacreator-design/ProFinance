import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { getPaymentSuggestions } from "@/lib/finance/match-data";
import { formatBRL } from "@/lib/money";
import { MatchActions } from "./match-actions";

export const metadata: Metadata = { title: "Pagamentos para conferir" };

export default function CheckPaymentsPage() {
  return (
    <PageTransition>
      <div className="show-money mx-auto max-w-xl">
        <Link href="/painel" transitionTypes={["nav-back"]} className="text-[15px] text-soft">
          ‹ Início
        </Link>
        <h1 className="mt-3 text-[22px] font-semibold">Pagamentos para conferir</h1>
        <p className="mt-1 text-sm text-soft">O banco mostra estes pagamentos. Confirme para marcar a conta com a data e o valor do banco.</p>
        <Suspense fallback={<div className="mt-5 h-40 animate-pulse rounded-[22px] bg-card" />}>
          <Suggestions />
        </Suspense>
      </div>
    </PageTransition>
  );
}

const clean = (s: string) => s.replace(/\|/g, " · ").replace(/\s{2,}/g, " ").trim();

async function Suggestions() {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");
  const list = await getPaymentSuggestions(
    todayISO(),
    household.members.map((m) => m.name),
  );

  if (!list.length) {
    return (
      <p className="mt-6 rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] px-4 py-6 text-center text-sm text-muted">
        Nada para conferir agora. Quando o banco mostrar o pagamento de uma conta em aberto, ele aparece aqui.
      </p>
    );
  }

  return (
    <ul className="stagger mt-5 space-y-3">
      {list.map(({ bill, tx, sure, fillsAmount, why }) => {
        const isIn = bill.direction === "receivable";
        return (
          <li key={`${bill.id}-${tx.id}`} className="rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{bill.description}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {isIn ? "Entrada" : "Conta"}
                  {bill.dueDate ? ` · vence ${shortDate(bill.dueDate)}` : ""}
                  {bill.amountCents === null ? " · sem valor" : ""}
                </p>
              </div>
              {bill.amountCents !== null && <span className="money shrink-0 font-semibold">{formatBRL(bill.amountCents)}</span>}
            </div>

            <div className="mt-3 rounded-2xl bg-veil/[0.05] px-3.5 py-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                No banco · {tx.institution}
                {tx.accountKind === "credit" ? " (cartão)" : ""}
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm">{clean(tx.description)}</p>
                <span className={`money shrink-0 text-sm font-semibold ${isIn ? "text-paid-ink" : ""}`}>{formatBRL(tx.amountCents)}</span>
              </div>
              <p className="mt-0.5 text-xs text-muted">{shortDate(tx.occurredOn)}</p>
            </div>

            <p className={`mt-2.5 text-xs ${sure ? "text-paid-ink" : "text-soon-ink"}`}>
              {why === "fatura" && sure && "✓ Fatura do cartão, mesmo valor"}
              {why === "fatura" && !sure && "Confira: pagamento da fatura desse banco"}
              {why === "nome" && "✓ Mesmo valor e nome parecido"}
              {why === "valor" && "Confira: mesmo valor, nome diferente"}
              {fillsAmount && ` · a conta fica com ${formatBRL(tx.amountCents)}`}
            </p>

            <MatchActions billId={bill.id} txId={tx.id} label={`${bill.description} ${isIn ? "recebida" : "paga"}`} isIn={isIn} />
          </li>
        );
      })}
    </ul>
  );
}
