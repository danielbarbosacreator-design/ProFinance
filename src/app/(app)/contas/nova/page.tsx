import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BillForm } from "@/components/finance/bill-form";
import { Card } from "@/components/ui";
import { getCategoriesFor, loadContext } from "@/lib/finance/data";

export const metadata: Metadata = { title: "Nova conta" };

export default function NewBillPage({ searchParams }: PageProps<"/contas/nova">) {
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/contas" className="text-sm font-medium text-brand">
        ← Contas
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">Nova conta</h1>
      <Suspense fallback={<div className="mt-5 h-96 animate-pulse rounded-2xl bg-line/50" />}>
        <NewBill searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewBill({ searchParams }: { searchParams: PageProps<"/contas/nova">["searchParams"] }) {
  const ctx = await loadContext(searchParams);
  const tipo = (await searchParams).tipo;
  const [expense, income] = await Promise.all([getCategoriesFor("expense"), getCategoriesFor("income")]);
  return (
    <Card className="mt-5">
      <BillForm
        householdId={ctx.household.id}
        environments={ctx.environments}
        expenseCategories={expense}
        incomeCategories={income}
        defaultEnvId={ctx.envId}
        defaultMonth={ctx.month.slice(0, 7)}
        defaultDirection={tipo === "receber" ? "receivable" : "payable"}
      />
    </Card>
  );
}
