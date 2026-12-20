"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setShowBalance } from "./actions";
import { CardFace } from "@/components/finance/bank-card";
import { shortDate } from "@/lib/dates";
import { cardTheme, type CardView } from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";

export type WalletBill = {
  month: string;
  dueDate: string | null;
  amountCents: number | null;
  status: string;
};
export type WalletItem =
  | {
      kind: "credit";
      id: string;
      card: CardView;
      owner: string | null;
      limitAge: string | null;
      closesOn: string | null;
      dueOn: string | null;
      updateDue: boolean;
      closedOn: string | null;
      updated: string;
      bills: WalletBill[];
      /** Conta do mesmo banco e da mesma pessoa, mostrada junto no mesmo cartão. */
      account: {
        id: string;
        /** A pessoa escolheu mostrar o saldo desta conta. */
        shown: boolean;
        balanceCents: number | null;
        age: string | null;
        updated: string;
      } | null;
    }
  | {
      kind: "bank";
      id: string;
      institution: string;
      brandColor: string | null;
      owner: string | null;
      shown: boolean;
      balanceCents: number | null;
      balanceAge: string | null;
      updated: string;
    };

const PEEK = 54; // quanto de cada cartão de trás aparece
const FACE = 196;
const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
const STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: "paga", cls: "bg-paid-soft text-paid-ink" },
  open: { label: "aberta", cls: "bg-veil/[0.08] text-soft" },
  renegotiating: { label: "renegociando", cls: "bg-soon-soft text-soon-ink" },
};

function AccountFace({
  item,
}: {
  item: Extract<WalletItem, { kind: "bank" }>;
}) {
  const t = cardTheme(item.brandColor);
  const soft =
    t.ink === "#ffffff" ? "rgb(255 255 255 / 0.78)" : "rgb(11 11 12 / 0.7)";
  return (
    <div
      className="relative h-[196px] overflow-hidden rounded-[20px] p-[18px]"
      style={{
        background: t.background,
        color: t.ink,
        boxShadow: `0 14px 30px ${t.shadow}`,
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold tracking-tight">
            {item.institution}
          </p>
          <p className="truncate text-xs" style={{ color: soft }}>
            Conta
          </p>
        </div>
        {item.owner && (
          <span className="shrink-0 rounded-full bg-black/25 px-2.5 py-1 text-xs font-semibold">
            {item.owner}
          </span>
        )}
      </div>
      <div className="absolute inset-x-[18px] bottom-[18px]">
        <p className="text-xs" style={{ color: soft }}>
          Saldo{item.shown && item.balanceAge ? ` · ${item.balanceAge}` : ""}
        </p>
        {item.shown ? (
          <p className="money text-[26px] font-semibold leading-tight">
            {item.balanceCents === null ? "—" : formatBRL(item.balanceCents)}
          </p>
        ) : (
          <p className="text-[18px] font-semibold leading-tight">
            Saldo escondido
          </p>
        )}
      </div>
    </div>
  );
}

/** Carteira: cartões e contas empilhados; tocar num de trás traz para a frente. Embaixo, o do momento. */
export function Wallet({ items }: { items: WalletItem[] }) {
  const [selected, setSelected] = useState(items[0]?.id ?? "");
  const front = items.find((i) => i.id === selected) ?? items[0];
  if (!front) return null;
  const order = [...items.filter((i) => i.id !== front.id), front];

  return (
    <>
      <div
        className="relative mt-4"
        style={{ height: (order.length - 1) * PEEK + FACE }}
      >
        {order.map((item, idx) => {
          const isFront = item.id === front.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={isFront}
              onClick={() => setSelected(item.id)}
              aria-label={
                isFront
                  ? undefined
                  : `Mostrar ${item.kind === "credit" ? item.card.institution : `conta ${item.institution}`}`
              }
              className="absolute inset-x-0 block text-left transition-[top] duration-300 ease-out disabled:cursor-default"
              style={{ top: idx * PEEK, zIndex: idx }}
            >
              {item.kind === "credit" ? (
                <CardFace
                  card={item.card}
                  owner={item.owner}
                  limitAge={item.limitAge}
                  account={
                    item.account?.shown
                      ? {
                          balanceCents: item.account.balanceCents,
                          age: item.account.age,
                        }
                      : null
                  }
                />
              ) : (
                <AccountFace item={item} />
              )}
            </button>
          );
        })}
      </div>
      {order.length > 1 && (
        <p className="mt-2 text-center text-xs text-muted">
          Toque num cartão de trás para trocar
        </p>
      )}

      <section
        key={front.id}
        className="rise mt-4 rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-4"
      >
        {front.kind === "credit" ? (
          <CardDetails item={front} />
        ) : (
          <AccountDetails item={front} />
        )}
      </section>
    </>
  );
}

function CardDetails({
  item,
}: {
  item: Extract<WalletItem, { kind: "credit" }>;
}) {
  const c = item.card;
  const due = c.billDueDate ?? item.dueOn;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat
          label="Fatura"
          value={c.billCents === null ? "—" : formatBRL(c.billCents)}
          money
        />
        <Stat label="Vence" value={due ? shortDate(due) : "—"} />
        <Stat
          label="Fecha"
          value={item.closesOn ? shortDate(item.closesOn) : "—"}
        />
      </div>
      <p
        className={`mt-3 text-xs ${item.updateDue ? "font-medium text-soon-ink" : "text-muted"}`}
      >
        {c.billCents === null
          ? "Fatura ainda não informada."
          : item.updateDue && item.closedOn
            ? `Fechou em ${shortDate(item.closedOn)}. Mande o print da fatura nova.`
            : `Fatura ${item.updated}.`}
      </p>
      {item.account?.shown && (
        <p className="mt-1 text-xs text-muted">
          Saldo da conta{" "}
          {item.account.updated.replace("atualizada", "atualizado")}.
        </p>
      )}
      <Link
        href="/cartoes/print"
        className="press mt-3 flex w-full items-center justify-center rounded-xl bg-brand py-3 text-[15px] font-semibold text-on-brand"
      >
        Atualizar com prints
      </Link>
      <Link
        href={`/cartoes/${c.id}/atualizar`}
        className="mt-2.5 block text-center text-sm text-soft"
      >
        Digitar a fatura
      </Link>

      <h3 className="mt-5 text-[15px] font-semibold">Faturas</h3>
      {item.bills.length ? (
        <ul className="mt-2 divide-y divide-veil/[0.06]">
          {item.bills.map((b) => {
            const st = STATUS[b.status] ?? STATUS.open;
            const [y, m] = b.month.split("-").map(Number);
            return (
              <li key={b.month} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium capitalize">
                    {MONTHS[m - 1]} {y}
                  </span>
                  {b.dueDate && (
                    <span className="block text-xs text-muted">
                      vence {shortDate(b.dueDate)}
                    </span>
                  )}
                </span>
                <span className="money shrink-0 text-[15px] font-semibold">
                  {b.amountCents === null
                    ? "a informar"
                    : formatBRL(b.amountCents)}
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}
                >
                  {st.label}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-muted">
          As faturas informadas aparecem aqui, mês a mês.
        </p>
      )}
      {item.account && (
        <BalanceSwitch id={item.account.id} shown={item.account.shown} />
      )}
      <Link
        href={`/cartoes/${c.id}`}
        className="mt-4 block text-center text-sm text-muted"
      >
        Editar ou remover cartão
      </Link>
      {item.account && (
        <Link
          href={`/cartoes/${item.account.id}`}
          className="mt-2 block text-center text-sm text-muted"
        >
          Editar ou remover conta
        </Link>
      )}
    </>
  );
}

function AccountDetails({
  item,
}: {
  item: Extract<WalletItem, { kind: "bank" }>;
}) {
  return (
    <>
      <p className="text-xs text-muted">
        {item.shown
          ? `Saldo ${item.updated.replace("atualizada", "atualizado")}`
          : "O saldo desta conta está escondido."}
      </p>
      <Link
        href="/cartoes/print"
        className="press mt-3 flex w-full items-center justify-center rounded-xl bg-brand py-3 text-[15px] font-semibold text-on-brand"
      >
        Atualizar com print
      </Link>
      <BalanceSwitch id={item.id} shown={item.shown} />
      <Link
        href={`/cartoes/${item.id}`}
        className="mt-4 block text-center text-sm text-muted"
      >
        Editar ou remover conta
      </Link>
    </>
  );
}

function Stat({
  label,
  value,
  money = false,
}: {
  label: string;
  value: string;
  money?: boolean;
}) {
  return (
    <div className="rounded-[16px] bg-veil/[0.05] p-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`${money ? "money" : "num"} mt-1 text-base font-semibold`}>
        {value}
      </p>
    </div>
  );
}

/** Mostrar ou esconder o saldo da conta deste banco (fica salvo; nada é apagado). */
function BalanceSwitch({ id, shown }: { id: string; shown: boolean }) {
  const [on, setOn] = useState(shown);
  const [pending, start] = useTransition();
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-[16px] bg-veil/[0.05] px-3.5 py-3">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium">
          Mostrar saldo da conta
        </span>
        <span className="block text-xs text-muted">
          {on
            ? "Aparece no cartão e no dinheiro em conta."
            : "Escondido: não aparece nem entra no total."}
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Mostrar saldo da conta"
        disabled={pending}
        onClick={() => {
          const next = !on;
          setOn(next);
          start(() => setShowBalance(id, next));
        }}
        className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-60 ${on ? "bg-paid" : "bg-veil/20"}`}
      >
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left] ${on ? "left-[22px]" : "left-0.5"}`}
        />
      </button>
    </div>
  );
}
