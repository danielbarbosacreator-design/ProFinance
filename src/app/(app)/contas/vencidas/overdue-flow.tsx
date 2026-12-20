"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { payFull, setBillStatus, undoPayment } from "../actions";
import { shortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

type OverdueBill = {
  id: string;
  description: string;
  dueDate: string;
  restCents: number | null;
  installment: string | null;
};
type Choice = "paid" | "owe" | "removed";

const daysLate = (due: string, today: string) =>
  Math.round((Date.parse(today) - Date.parse(due)) / 86400000);

/**
 * Conferir vencidas, uma por vez: "Já paguei" (registra o pagamento com a data de hoje, como o botão Pagar),
 * "Ainda devo" (segue para a próxima) ou "Não é mais conta" (cancela; não apaga). Dá para desfazer a última.
 */
export function OverdueFlow({
  bills,
  today,
}: {
  bills: OverdueBill[];
  today: string;
}) {
  const [i, setI] = useState(0);
  const [done, setDone] = useState<{ choice: Choice; paymentId?: string }[]>(
    [],
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!bills.length) {
    return (
      <div className="rise mt-10 text-center">
        <p className="text-xl font-semibold">Nenhuma conta vencida</p>
        <p className="mt-1 text-sm text-soft">Tudo em dia.</p>
        <Link
          href="/painel"
          className="press mt-6 inline-flex rounded-xl bg-brand px-6 py-3 text-[15px] font-semibold text-on-brand"
        >
          Voltar ao Início
        </Link>
      </div>
    );
  }

  if (i >= bills.length) {
    const count = (c: Choice) => done.filter((d) => d.choice === c).length;
    const parts = [
      count("paid") &&
        `${count("paid")} ${count("paid") === 1 ? "paga" : "pagas"}`,
      count("owe") && `${count("owe")} a pagar`,
      count("removed") &&
        `${count("removed")} ${count("removed") === 1 ? "tirada" : "tiradas"}`,
    ].filter(Boolean);
    return (
      <div className="rise mt-10 flex flex-col items-center text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-paid-soft text-paid-ink">
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path className="draw" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <p className="mt-4 text-xl font-semibold">Tudo conferido</p>
        <p className="mt-1 text-sm text-soft">{parts.join(" · ")}</p>
        <Link
          href="/painel"
          className="press mt-6 inline-flex rounded-xl bg-brand px-6 py-3 text-[15px] font-semibold text-on-brand"
        >
          Voltar ao Início
        </Link>
      </div>
    );
  }

  const b = bills[i];
  const late = daysLate(b.dueDate, today);

  function choose(choice: Choice) {
    setError(null);
    start(async () => {
      let paymentId: string | undefined;
      if (choice === "paid") {
        const res = await payFull(b.id);
        if (res.error || !res.paymentId) {
          setError(res.error ?? "Não foi possível marcar como paga.");
          return;
        }
        paymentId = res.paymentId;
      } else if (choice === "removed") {
        await setBillStatus(b.id, "canceled");
      }
      setDone((d) => [...d, { choice, paymentId }]);
      setI((n) => n + 1);
    });
  }

  function undo() {
    const last = done[done.length - 1];
    if (!last) return;
    const prev = bills[i - 1];
    start(async () => {
      if (last.choice === "paid" && last.paymentId)
        await undoPayment(last.paymentId);
      if (last.choice === "removed") await setBillStatus(prev.id, "open");
      setDone((d) => d.slice(0, -1));
      setI((n) => n - 1);
    });
  }

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-semibold">Conferir vencidas</h1>
        <span className="text-sm text-muted">
          {i + 1} de {bills.length}
        </span>
      </div>
      <div className="mt-3 flex gap-1" aria-hidden="true">
        {bills.map((x, n) => (
          <span
            key={x.id}
            className={`h-1 flex-1 rounded-full transition-colors duration-300 ${n < i ? "bg-ink" : n === i ? "bg-ink/60" : "bg-veil/15"}`}
          />
        ))}
      </div>

      <section
        key={b.id}
        className="card-in mt-6 rounded-[26px] border border-veil/[0.08] bg-veil/[0.05] p-6 text-center"
      >
        <p className="text-sm text-late-ink">
          venceu {shortDate(b.dueDate)}
          {late > 0 ? ` · há ${late} ${late === 1 ? "dia" : "dias"}` : ""}
        </p>
        <p className="mt-2 text-[22px] font-semibold leading-tight">
          {b.description}
        </p>
        {b.installment && (
          <p className="mt-0.5 text-sm text-muted">parcela {b.installment}</p>
        )}
        <p className="money mt-4 text-[34px] font-semibold leading-none">
          {b.restCents === null ? "valor a informar" : formatBRL(b.restCents)}
        </p>
        <p className="mt-5 text-[15px] text-soft">Você já pagou essa conta?</p>
      </section>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-[14px] bg-soon-soft px-3.5 py-2.5 text-sm text-soon-ink"
        >
          {error}
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={pending}
          onClick={() => choose("owe")}
          className="press h-[56px] rounded-[18px] border border-veil/10 bg-veil/[0.06] text-[15px] font-semibold disabled:opacity-60"
        >
          Ainda devo
        </button>
        {b.restCents === null ? (
          <Link
            href={`/contas/${b.id}`}
            className="press flex h-[56px] items-center justify-center rounded-[18px] bg-brand text-[15px] font-semibold text-on-brand"
          >
            Informar valor
          </Link>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => choose("paid")}
            className="press h-[56px] rounded-[18px] bg-brand text-[15px] font-semibold text-on-brand disabled:opacity-60"
          >
            Já paguei
          </button>
        )}
      </div>
      <p className="mt-2 text-center text-xs text-muted">
        &quot;Já paguei&quot; marca como paga com a data de hoje.
      </p>

      <div className="mt-6 flex items-center justify-between text-sm">
        <button
          type="button"
          disabled={pending || i === 0}
          onClick={undo}
          className="text-soft disabled:opacity-0"
        >
          ‹ Desfazer
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => choose("removed")}
          className="text-muted"
        >
          Não é mais conta
        </button>
      </div>
    </div>
  );
}
