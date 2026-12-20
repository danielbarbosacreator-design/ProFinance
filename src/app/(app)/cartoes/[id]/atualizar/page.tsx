import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import { requireUser } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { getBankAccount } from "@/lib/finance/bank-data";
import { billBank, sameBank } from "@/lib/finance/bank-colors";
import { createClient } from "@/lib/supabase/server";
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
  // Veio do print com uma fatura que talvez já esteja no Início: chega preenchido para conferir e juntar.
  const fromPrint =
    typeof sp.valor === "string" && /^\d+$/.test(sp.valor)
      ? Number(sp.valor)
      : null;
  const dueFromPrint =
    typeof sp.vence === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.vence)
      ? sp.vence
      : null;

  // Vencimento sugerido: o da fatura que acabou de fechar; se ele já passou, o da próxima.
  const cycle = cardCycle(card, today);
  let defaultDue = dueFromPrint ?? card.billDueDate ?? "";
  if (!dueFromPrint && cycle && card.dueDay) {
    const closed = nextDue(card.dueDay, addDays(cycle.openedOn, 1));
    defaultDue = closed >= today ? closed : cycle.dueOn;
  }

  // Faturas desse banco que já estão no Início (lançadas à mão, importadas ou da repetição):
  // a tela pergunta se é a mesma, para juntar em vez de duplicar.
  const supabase = await createClient();
  const [ty, tm] = today.split("-").map(Number);
  const monthStart = (shift: number) => {
    const d = new Date(Date.UTC(ty, tm - 1 + shift, 1));
    return d.toISOString().slice(0, 10);
  };
  const { data: rows } = await supabase
    .from("bills")
    .select(
      "id, description, card_bank, card_owner, due_date, reference_month, status, amount_cents, source_key",
    )
    .eq("direction", "payable")
    .neq("status", "canceled")
    .gte("reference_month", monthStart(-1))
    .lte("reference_month", monthStart(3))
    .limit(400);
  // Mês em que o cartão já tem a própria conta: atualizar só troca o valor, não precisa perguntar.
  const keyedMonths = new Set(
    (rows ?? [])
      .filter((b) => String(b.source_key ?? "").startsWith(`card:${id}:`))
      .map((b) => String(b.reference_month).slice(0, 7)),
  );
  const candidates = (rows ?? [])
    .filter(
      (b) =>
        !String(b.source_key ?? "").startsWith("card:") &&
        !keyedMonths.has(String(b.reference_month).slice(0, 7)) &&
        (!b.card_owner || b.card_owner === card.ownerId) &&
        sameBank(
          billBank({
            description: String(b.description),
            cardBank: (b.card_bank as string | null) ?? null,
          }),
          card.institution,
        ),
    )
    .map((b) => ({
      id: String(b.id),
      description: String(b.description),
      dueDate: (b.due_date as string | null) ?? null,
      month: String(b.reference_month).slice(0, 7),
      paid: b.status === "paid",
      amountCents: b.amount_cents === null ? null : Number(b.amount_cents),
    }));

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
        amountCents={fromPrint ?? card.billCents}
        freeCents={card.availableLimitCents}
        isNew={isNew}
        candidates={candidates}
      />
    </>
  );
}
