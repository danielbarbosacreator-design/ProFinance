import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { isOverdue, remainingCents } from "@/lib/finance/calc";
import { getOpenBills } from "@/lib/finance/data";
import { OverdueFlow } from "./overdue-flow";

export const metadata: Metadata = { title: "Conferir vencidas" };

export default function OverduePage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Link
          href="/painel"
          transitionTypes={["nav-back"]}
          className="text-[15px] text-soft"
        >
          ‹ Início
        </Link>
        <Suspense
          fallback={
            <div className="mt-6 h-72 animate-pulse rounded-[26px] bg-card" />
          }
        >
          <Overdue />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function Overdue() {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");
  const today = todayISO();
  const bills = (await getOpenBills(null))
    .filter((b) => b.direction === "payable" && isOverdue(b, today))
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
    .map((b) => ({
      id: b.id,
      description: b.description,
      dueDate: b.dueDate!,
      restCents: remainingCents(b),
      installment:
        b.installmentNumber && b.installmentTotal
          ? `${b.installmentNumber}/${b.installmentTotal}`
          : null,
    }));
  return <OverdueFlow bills={bills} today={today} />;
}
