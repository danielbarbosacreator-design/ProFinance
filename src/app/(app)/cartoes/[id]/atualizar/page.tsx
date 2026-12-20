import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { requireUser } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { getBankAccount } from "@/lib/finance/bank-data";
import { addDays, cardCycle, isUuid } from "@/lib/finance/banks";
import { nextDue } from "@/lib/finance/card-bill";
import { BillUpdate } from "./bill-update";

export const metadata: Metadata = { title: "Atualizar fatura" };

export default function UpdateBillPage({
  params,
  searchParams,
}: PageProps<"/cartoes/[id]/atualizar">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Suspense
          fallback={
            <div className="h-72 animate-pulse rounded-[22px] bg-card" />
          }
        >
          <Update params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function Update({
  params,
  searchParams,
}: {
  params: PageProps<"/cartoes/[id]/atualizar">["params"];
  searchParams: PageProps<"/cartoes/[id]/atualizar">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  await requireUser();
  if (!isUuid(id)) notFound();
  const card = await getBankAccount(id);
  if (!card || card.kind !== "credit") notFound();
  const today = todayISO();
  const isNew = sp.novo === "1";

  // Vencimento sugerido: o da fatura que acabou de fechar; se ele já passou, o da próxima.
  const cycle = cardCycle(card, today);
  let defaultDue = card.billDueDate ?? "";
  if (cycle && card.dueDay) {
    const closed = nextDue(card.dueDay, addDays(cycle.openedOn, 1));
    defaultDue = closed >= today ? closed : cycle.dueOn;
  }

  return (
    <>
      <Link
        href={`/cartoes/${id}`}
        transitionTypes={["nav-back"]}
        className="text-[15px] text-soft"
      >
        ‹ {card.institution}
      </Link>
      <h1 className="rise mt-3 text-[26px] font-semibold leading-tight tracking-tight">
        {isNew
          ? "Cartão salvo. Qual é a fatura?"
          : `Fatura do ${card.institution}`}
      </h1>
      <p className="mt-1 text-sm text-soft">
        {isNew
          ? "Informe agora ou pule. Depois é uma vez por mês, quando a fatura fechar."
          : "Uma vez por mês, quando a fatura fechar."}
      </p>
      <BillUpdate
        id={id}
        institution={card.institution}
        today={today}
        defaultDue={defaultDue}
        amountCents={card.billCents}
        freeCents={card.availableLimitCents}
        isNew={isNew}
      />
    </>
  );
}
