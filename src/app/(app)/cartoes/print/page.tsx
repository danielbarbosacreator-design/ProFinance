import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { getBankAccounts } from "@/lib/finance/bank-data";
import { getEnvironments } from "@/lib/finance/data";
import { PrintFlow } from "./print-flow";

export const metadata: Metadata = { title: "Mandar print" };

export default function PrintPage({
  searchParams,
}: PageProps<"/cartoes/print">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Link
          href="/cartoes"
          transitionTypes={["nav-back"]}
          className="text-[15px] text-soft"
        >
          ‹ Cartões
        </Link>
        <Suspense
          fallback={
            <div className="mt-4 h-72 animate-pulse rounded-[22px] bg-card" />
          }
        >
          <Print searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function Print({
  searchParams,
}: {
  searchParams: PageProps<"/cartoes/print">["searchParams"];
}) {
  const sp = await searchParams;
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");
  const [accounts, environments] = await Promise.all([
    getBankAccounts(),
    getEnvironments(),
  ]);
  const manual = sp.manual === "1";
  return (
    <>
      <h1 className="rise mt-3 text-[26px] font-semibold leading-tight tracking-tight">
        {manual ? "Cartão ou conta" : "Mande os prints"}
      </h1>
      <p className="mt-1 text-sm text-soft">
        Sem conectar banco e sem senha. Pode ser um banco por vez ou vários
        juntos.
      </p>
      <PrintFlow
        today={todayISO()}
        members={household.members.map((m) => ({ id: m.userId, name: m.name }))}
        environments={environments.map((e) => ({ id: e.id, name: e.name }))}
        meId={user.id}
        existing={accounts.map((a) => ({
          id: a.id,
          kind: a.kind,
          institution: a.institution,
          ownerId: a.ownerId,
          dueDay: a.dueDay,
          showBalance: a.showBalance,
        }))}
        startManual={manual}
        startKind={sp.tipo === "conta" ? "bank" : "credit"}
        aiOn={!!process.env.ANTHROPIC_API_KEY}
      />
    </>
  );
}
