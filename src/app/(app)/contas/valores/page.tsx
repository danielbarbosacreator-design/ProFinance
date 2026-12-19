import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { getBillsForMonth, loadContext } from "@/lib/finance/data";
import { monthLabel, shortDate } from "@/lib/dates";
import { AmountRow } from "./amount-row";

export const metadata: Metadata = { title: "Contas sem valor" };

export default function MissingValuesPage({ searchParams }: PageProps<"/contas/valores">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Link href="/painel" transitionTypes={["nav-back"]} className="text-sm font-medium text-ink">
          ← Início
        </Link>
        <Suspense fallback={<div className="mt-5 h-64 animate-pulse rounded-2xl bg-card" />}>
          <MissingValues searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function MissingValues({ searchParams }: { searchParams: PageProps<"/contas/valores">["searchParams"] }) {
  const { month } = await loadContext(searchParams);
  const bills = (await getBillsForMonth(month, null)).filter((b) => b.amountCents === null && b.status !== "canceled");

  return (
    <div className="mt-3">
      <h1 className="text-2xl font-semibold tracking-tight">Contas sem valor</h1>
      <p className="mt-1 text-sm text-muted">
        {bills.length
          ? `Preencha o valor de cada uma para o resumo de ${monthLabel(month)} ficar certo.`
          : `Tudo preenchido em ${monthLabel(month)}.`}
      </p>
      {bills.length > 0 ? (
        <ul className="stagger mt-5 space-y-2">
          {bills.map((b) => (
            <AmountRow
              key={b.id}
              id={b.id}
              name={b.description}
              when={[
                b.direction === "receivable" ? "entrada" : b.status === "paid" ? "paga" : null,
                b.dueDate ? `vence ${shortDate(b.dueDate)}` : "sem data",
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ))}
        </ul>
      ) : (
        <Link href="/painel" transitionTypes={["nav-back"]} className="press mt-6 flex h-14 items-center justify-center rounded-[18px] bg-ink font-semibold text-paper">
          Voltar ao Início
        </Link>
      )}
    </div>
  );
}
