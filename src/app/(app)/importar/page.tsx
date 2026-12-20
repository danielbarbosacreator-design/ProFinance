import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { loadContext } from "@/lib/finance/data";
import { Importer, type ImportKind } from "./importer";

export const metadata: Metadata = { title: "Importar" };

export default function ImportPage({ searchParams }: PageProps<"/importar">) {
  return (
    <PageTransition>
      <div className="show-money mx-auto max-w-xl">
        <Link href="/painel" transitionTypes={["nav-back"]} className="text-[15px] text-soft">
          ‹ Início
        </Link>
        <Suspense fallback={<div className="mt-5 h-72 animate-pulse rounded-[24px] bg-card" />}>
          <ImportBody searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function ImportBody({ searchParams }: { searchParams: PageProps<"/importar">["searchParams"] }) {
  const ctx = await loadContext(searchParams);
  const tipo = (await searchParams).tipo;
  const kind: ImportKind = tipo === "planilha" || tipo === "extrato" || tipo === "voz" ? tipo : "print";
  return (
    <Importer
      key={kind}
      kind={kind}
      environments={ctx.environments.map((e) => ({ id: e.id, name: e.name }))}
      defaultEnvironment={ctx.envId ?? ctx.environments[0]?.id ?? ""}
      month={ctx.month}
      today={ctx.today}
    />
  );
}
