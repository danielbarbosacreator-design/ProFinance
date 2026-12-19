import type { Metadata } from "next";
import Link from "next/link";
import { PageTransition } from "@/components/motion/page-transition";
import { Suspense } from "react";
import { BillForm } from "@/components/finance/bill-form";
import { Card } from "@/components/ui";
import { getCategoriesFor, getIncomeSources, loadContext } from "@/lib/finance/data";

export const metadata: Metadata = { title: "Novo lançamento" };

export default function NewBillPage({ searchParams }: PageProps<"/contas/nova">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Link href="/painel" transitionTypes={["nav-back"]} className="text-sm font-medium text-brand">
          ← Início
        </Link>
        <Suspense fallback={<div className="mt-5 h-96 animate-pulse rounded-2xl bg-line/50" />}>
          <NewBill searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function NewBill({ searchParams }: { searchParams: PageProps<"/contas/nova">["searchParams"] }) {
  const ctx = await loadContext(searchParams);
  const tipo = (await searchParams).tipo;
  const [expense, income, sources] = await Promise.all([getCategoriesFor("expense"), getCategoriesFor("income"), getIncomeSources(ctx.environments)]);
  return (
    <Card className="mt-4">
      <BillForm
        householdId={ctx.household.id}
        environments={ctx.environments}
        expenseCategories={expense}
        incomeCategories={income}
        defaultEnvId={ctx.envId}
        defaultMonth={ctx.month.slice(0, 7)}
        defaultDirection={tipo === "receber" ? "receivable" : "payable"}
        incomeSources={sources}
        heading
      />
    </Card>
  );
}
