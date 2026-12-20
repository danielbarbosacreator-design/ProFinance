import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountForm } from "@/components/finance/account-form";
import { CardFace } from "@/components/finance/bank-card";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { getBankAccount } from "@/lib/finance/bank-data";
import {
  ageText,
  billUpdateDue,
  cardCycle,
  cardTheme,
  cardView,
  isUuid,
} from "@/lib/finance/banks";
import { getEnvironments } from "@/lib/finance/data";
import { formatBRL } from "@/lib/money";
import { firstName, updatedLabel } from "../parts";
import { RemoveButton } from "./remove-button";

export const metadata: Metadata = { title: "Cartão" };

export default function CardPage({
  params,
  searchParams,
}: PageProps<"/cartoes/[id]">) {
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
            <div className="mt-4 h-[210px] animate-pulse rounded-[22px] bg-card" />
          }
        >
          <Detail params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function Detail({
  params,
  searchParams,
}: {
  params: PageProps<"/cartoes/[id]">["params"];
  searchParams: PageProps<"/cartoes/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  if (!isUuid(id)) notFound();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");
  const [raw, environments] = await Promise.all([
    getBankAccount(id),
    getEnvironments(),
  ]);
  if (!raw) notFound();

  const today = todayISO();
  const members = household.members.map((m) => ({
    id: m.userId,
    name: m.name,
  }));
  const ownerName =
    household.members.find((m) => m.userId === raw.ownerId)?.name ?? "";
  const owner =
    household.members.length > 1 && ownerName ? firstName(ownerName) : null;
  const values = {
    id: raw.id,
    kind: raw.kind,
    institution: raw.institution,
    ownerId: raw.ownerId,
    environmentId: raw.environmentId,
    limitCents: raw.creditLimitCents,
    freeCents: raw.availableLimitCents,
    closeDay: raw.closeDay,
    dueDay: raw.dueDay,
    balanceCents: raw.balanceCents,
  };
  const form = (
    <AccountForm
      kind={raw.kind}
      values={values}
      members={members}
      environments={environments.map((e) => ({ id: e.id, name: e.name }))}
      meId={user.id}
    />
  );

  if (raw.kind === "bank") {
    return (
      <>
        <section className="rise mt-4 rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-5">
          <p className="flex items-center gap-2 text-sm text-soft">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: cardTheme(raw.brandColor).dot }}
            />
            Conta {raw.institution}
            {owner ? ` · ${owner}` : ""}
          </p>
          <p className="money mt-2 text-[32px] font-semibold leading-none">
            {raw.balanceCents === null ? "—" : formatBRL(raw.balanceCents)}
          </p>
          <p className="mt-2 text-xs text-muted">
            Saldo{" "}
            {updatedLabel(raw.dataAt, today).replace(
              "atualizada",
              "atualizado",
            )}
          </p>
        </section>
        <h2 className="mt-6 px-1 text-[17px] font-semibold">Atualizar saldo</h2>
        {form}
        <div className="mt-6">
          <RemoveButton id={raw.id} label="conta" />
        </div>
      </>
    );
  }

  const card = cardView(raw);
  const cycle = cardCycle(card, today);
  const due = billUpdateDue(card, today);
  const billDue = card.billDueDate;

  return (
    <>
      {sp.ok === "cartao" && (
        <p className="pop-in mt-4 rounded-2xl bg-paid-soft px-4 py-3 text-sm font-medium text-paid-ink">
          Cartão salvo.
        </p>
      )}
      {sp.ok === "fatura" && (
        <p className="pop-in mt-4 rounded-2xl bg-paid-soft px-4 py-3 text-sm font-medium text-paid-ink">
          Fatura salva e lançada no Início.
        </p>
      )}
      <div
        className="rise mt-4"
        style={{ "--d": "30ms" } as React.CSSProperties}
      >
        <CardFace
          card={card}
          owner={owner}
          large
          limitAge={
            card.availableLimitCents === null
              ? null
              : ageText(card.limitAt, today)
          }
        />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Tile
          label="Fatura"
          value={card.billCents === null ? "—" : formatBRL(card.billCents)}
        />
        <Tile
          label="Fecha"
          value={cycle ? shortDate(cycle.closesOn) : "—"}
          plain
        />
        <Tile
          label="Vence"
          value={
            billDue ? shortDate(billDue) : cycle ? shortDate(cycle.dueOn) : "—"
          }
          plain
        />
      </div>
      <p
        className={`mt-2.5 px-1 text-xs ${due.due ? "font-medium text-soon-ink" : "text-muted"}`}
      >
        {card.billCents === null
          ? "Fatura ainda não informada."
          : due.due && due.closedOn
            ? `O cartão fechou em ${shortDate(due.closedOn)}. Atualize a fatura.`
            : `Fatura ${updatedLabel(card.dataAt, today)}.`}
      </p>

      <Link
        href={`/cartoes/${card.id}/atualizar`}
        className="press mt-4 flex w-full items-center justify-center rounded-xl bg-brand py-3.5 text-[15px] font-semibold text-on-brand"
      >
        Atualizar fatura
      </Link>

      <details className="mt-6 rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] px-4 py-3">
        <summary className="cursor-pointer text-[15px] font-semibold">
          Editar cartão
        </summary>
        {form}
      </details>
      <div className="mt-4">
        <RemoveButton id={card.id} label="cartão" />
      </div>
    </>
  );
}

function Tile({
  label,
  value,
  plain = false,
}: {
  label: string;
  value: string;
  plain?: boolean;
}) {
  return (
    <div className="rounded-[18px] bg-veil/[0.05] p-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`${plain ? "num" : "money"} mt-1 text-base font-semibold`}>
        {value}
      </p>
    </div>
  );
}
