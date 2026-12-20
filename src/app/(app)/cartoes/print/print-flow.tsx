"use client";

import { useActionState, useRef, useState } from "react";
import { BankPicker } from "@/components/finance/bank-picker";
import {
  FormMessage,
  SubmitButton,
  inputClass,
  labelClass,
} from "@/components/ui";
import { sameBank } from "@/lib/finance/bank-colors";
import { readScreen } from "@/lib/finance/card-bill";
import { readImageText } from "@/lib/import/ocr";
import { PdfPasswordError, readPdfText } from "@/lib/import/pdf";
import { centsToInput } from "@/lib/money";
import { saveFromPrint, type FormState } from "../actions";

type Existing = {
  id: string;
  kind: "credit" | "bank";
  institution: string;
  ownerId: string;
};

/**
 * Cadastrar ou atualizar pelo print: a pessoa manda o print da tela do cartão ou da conta (ou o PDF),
 * o app lê no celular, mostra o que achou para conferir e salva. Sem print, a mesma tela vazia.
 */
export function PrintFlow({
  today,
  members,
  environments,
  meId,
  existing,
  startManual,
  startKind,
}: {
  today: string;
  members: { id: string; name: string }[];
  environments: { id: string; name: string }[];
  meId: string;
  existing: Existing[];
  startManual: boolean;
  startKind: "credit" | "bank";
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveFromPrint,
    {},
  );
  const [step, setStep] = useState<"pick" | "check">(
    startManual ? "check" : "pick",
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [kind, setKind] = useState<"credit" | "bank">(startKind);
  const [bank, setBank] = useState("");
  const [owner, setOwner] = useState(meId);
  const [env, setEnv] = useState(environments[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [limit, setLimit] = useState("");
  const [free, setFree] = useState("");
  const [closeDay, setCloseDay] = useState("");
  const [balance, setBalance] = useState("");

  const credit = kind === "credit";
  const match = existing.find(
    (a) =>
      a.kind === kind && a.ownerId === owner && sameBank(a.institution, bank),
  );
  const first = (n: string) => n.trim().split(/\s+/)[0] || n;

  async function read(file: File) {
    setNote(null);
    const pdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    try {
      let text: string;
      if (pdf) {
        setBusy("Lendo o PDF…");
        text = await readPdfText(file);
      } else {
        setBusy("Lendo o print…");
        text = await readImageText(file, (p) =>
          setBusy(`Lendo o print… ${Math.round(p * 100)}%`),
        );
      }
      const r = readScreen(text, today);
      const k =
        r.kind ??
        (r.balanceCents !== null && r.amountCents === null ? "bank" : "credit");
      setKind(k);
      if (r.bank) setBank(r.bank);
      setAmount(r.amountCents === null ? "" : centsToInput(r.amountCents));
      setDue(r.dueDate ?? "");
      setLimit(r.limitCents === null ? "" : centsToInput(r.limitCents));
      setFree(r.freeCents === null ? "" : centsToInput(r.freeCents));
      setCloseDay(r.closeDate ? String(Number(r.closeDate.slice(8, 10))) : "");
      setBalance(r.balanceCents === null ? "" : centsToInput(r.balanceCents));
      const found =
        k === "bank"
          ? r.balanceCents !== null
          : r.amountCents !== null ||
            r.freeCents !== null ||
            r.limitCents !== null;
      setNote(
        found
          ? {
              ok: true,
              text: r.bank
                ? "Li o print. Confira e salve."
                : "Li o print. Escolha o banco e confira.",
            }
          : {
              ok: false,
              text: "Não consegui ler os valores desse print. Preencha abaixo.",
            },
      );
    } catch (e) {
      setNote({
        ok: false,
        text:
          e instanceof PdfPasswordError
            ? "Esse PDF tem senha. Mande um print da tela."
            : "Não consegui ler esse arquivo. Preencha abaixo.",
      });
    } finally {
      setBusy(null);
      setStep("check");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const picker = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*,application/pdf"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void read(f);
      }}
    />
  );

  if (step === "pick") {
    return (
      <div className="mt-6">
        {picker}
        <ol className="space-y-3">
          {[
            "Abra o app do banco na tela do cartão (fatura e limite) ou da conta (saldo).",
            "Tire um print da tela.",
            "Mande aqui. O app lê no seu celular e você confere antes de salvar.",
          ].map((t, i) => (
            <li key={t} className="flex gap-3 text-[15px]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-veil/10 text-sm font-semibold">
                {i + 1}
              </span>
              <span className="pt-0.5 text-soft">{t}</span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => fileRef.current?.click()}
          className="press mt-6 w-full rounded-xl bg-brand py-3.5 text-[15px] font-semibold text-on-brand disabled:opacity-60"
        >
          {busy ?? "Escolher print ou PDF"}
        </button>
        <button
          type="button"
          onClick={() => setStep("check")}
          className="mt-3 block w-full text-center text-sm text-muted"
        >
          Preencher sem print
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="mt-5 space-y-5">
      {picker}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="institution" value={bank} />
      <input type="hidden" name="owner_id" value={owner} />
      <input type="hidden" name="environment_id" value={env} />

      {note && (
        <p
          className={`rounded-2xl px-4 py-3 text-sm ${note.ok ? "bg-paid-soft text-paid-ink" : "bg-soon-soft text-soon-ink"}`}
        >
          {note.text}
        </p>
      )}

      <div
        className="grid grid-cols-2 gap-1 rounded-full bg-veil/[0.06] p-1"
        role="tablist"
        aria-label="É cartão ou conta"
      >
        {(["credit", "bank"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={`rounded-full py-2.5 text-sm font-semibold transition ${kind === k ? "bg-ink text-paper" : "text-muted"}`}
          >
            {k === "credit" ? "Cartão de crédito" : "Conta"}
          </button>
        ))}
      </div>

      <div>
        <p className={labelClass}>Banco</p>
        <BankPicker value={bank} onChange={setBank} />
      </div>

      {members.length > 1 && (
        <div>
          <p className={labelClass}>De quem é</p>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={owner === m.id}
                onClick={() => setOwner(m.id)}
                className={`rounded-full border px-3.5 py-2 text-sm transition ${owner === m.id ? "border-ink bg-ink text-paper" : "border-line bg-field text-ink"}`}
              >
                {first(m.name)}
              </button>
            ))}
          </div>
        </div>
      )}

      {credit ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="amount" className={labelClass}>
                Fatura
              </label>
              <input
                id="amount"
                name="amount"
                inputMode="decimal"
                placeholder="0,00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${inputClass} money`}
              />
            </div>
            <div>
              <label htmlFor="due_date" className={labelClass}>
                Vence em
              </label>
              <input
                id="due_date"
                name="due_date"
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="free" className={labelClass}>
                Limite livre
              </label>
              <input
                id="free"
                name="free"
                inputMode="decimal"
                placeholder="0,00"
                value={free}
                onChange={(e) => setFree(e.target.value)}
                className={`${inputClass} money`}
              />
            </div>
            <div>
              <label htmlFor="limit" className={labelClass}>
                Limite total
              </label>
              <input
                id="limit"
                name="limit"
                inputMode="decimal"
                placeholder="0,00"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                className={`${inputClass} money`}
              />
            </div>
          </div>
          <div>
            <label htmlFor="close_day" className={labelClass}>
              Fecha no dia{" "}
              <span className="font-normal text-muted">
                (para avisar quando fechar)
              </span>
            </label>
            <input
              id="close_day"
              name="close_day"
              inputMode="numeric"
              maxLength={2}
              placeholder="10"
              value={closeDay}
              onChange={(e) => setCloseDay(e.target.value)}
              className={`${inputClass} w-28`}
            />
          </div>
          {!match && environments.length > 1 && (
            <div>
              <p className={labelClass}>A fatura entra em</p>
              <div className="flex flex-wrap gap-2">
                {environments.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={env === e.id}
                    onClick={() => setEnv(e.id)}
                    className={`rounded-full border px-3.5 py-2 text-sm transition ${env === e.id ? "border-ink bg-ink text-paper" : "border-line bg-field text-ink"}`}
                  >
                    {e.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div>
          <label htmlFor="balance" className={labelClass}>
            Saldo
          </label>
          <input
            id="balance"
            name="balance"
            inputMode="decimal"
            required
            placeholder="0,00"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            className={`${inputClass} money`}
          />
        </div>
      )}

      <p className="text-xs text-muted">
        {match
          ? `Vai atualizar ${credit ? "o cartão" : "a conta"} ${bank} que já está cadastrad${credit ? "o" : "a"}.`
          : bank
            ? `Vai cadastrar ${credit ? "o cartão" : "a conta"} ${bank}.`
            : "Escolha o banco para salvar."}
        {credit && amount ? " A fatura entra no Início, sem duplicar." : ""}
      </p>
      <FormMessage key={state.at} error={state.error} />
      <SubmitButton
        className="w-full py-3.5 text-[15px]"
        disabled={!bank.trim() || !!busy}
      >
        Salvar
      </SubmitButton>
      <button
        type="button"
        disabled={!!busy}
        onClick={() => fileRef.current?.click()}
        className="block w-full text-center text-sm text-muted"
      >
        {busy ?? "Ler outro print"}
      </button>
    </form>
  );
}
