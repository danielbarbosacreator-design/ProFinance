import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountForm } from "@/components/finance/account-form";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { getEnvironments } from "@/lib/finance/data";

export const metadata: Metadata = { title: "Adicionar" };

export default function NewAccountPage({
  searchParams,
}: PageProps<"/cartoes/novo">) {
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
            <div className="mt-4 h-96 animate-pulse rounded-[22px] bg-card" />
          }
        >
          <New searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function New({
  searchParams,
}: {
  searchParams: PageProps<"/cartoes/novo">["searchParams"];
}) {
  const sp = await searchParams;
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");
  const environments = await getEnvironments();
  const kind = sp.tipo === "conta" ? "bank" : "credit";
  return (
    <>
      <h1 className="rise mt-3 text-[26px] font-semibold leading-tight tracking-tight">
        Adicionar
      </h1>
      <p className="mt-1 text-sm text-soft">
        Sem conectar banco e sem senha: você informa o que vê no app do banco.
      </p>
      <AccountForm
        kind={kind}
        members={household.members.map((m) => ({ id: m.userId, name: m.name }))}
        environments={environments.map((e) => ({ id: e.id, name: e.name }))}
        meId={user.id}
      />
    </>
  );
}
