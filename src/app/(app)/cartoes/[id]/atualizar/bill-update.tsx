"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import {
  FormMessage,
  SubmitButton,
  inputClass,
  labelClass,
} from "@/components/ui";
import { readCardBill } from "@/lib/finance/card-bill";
import { readImageText } from "@/lib/import/ocr";
import { PdfPasswordError, readPdfText } from "@/lib/import/pdf";
import { formatBRL, centsToInput } from "@/lib/money";
import { saveCardBill, type FormState } from "../../actions";

/**
 * Atualizar a fatura: digitar, ou ler de um print/PDF (no próprio celular) e conferir antes de salvar.
 * O que não for encontrado fica vazio: nada é inventado.
 */
export function BillUpdate({
  id,
  institution,
  today,
  defaultDue,
  amountCents,
  freeCents,
  isNew,
}: {
  id: string;
  institution: string;
  today: string;
  defaultDue: string;
  amountCents: number | null;
  freeCents: number | null;
  isNew: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveCardBill, {});
  const [amount, setAmount] = useState(isNew ? "" : centsToInput(amountCents));
  const [due, setDue] = useState(defaultDue);
  const [free, setFree] = useState(isNew ? "" : centsToInput(freeCents));
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [options, setOptions] = useState<number[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  async function read(file: File) {
    setNote(null);
    setOptions([]);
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
      const r = readCardBill(text, today);
      const found: string[] = [];
      if (r.amountCents !== null) {
        setAmount(centsToInput(r.amountCents));
        found.push(`fatura ${formatBRL(r.amountCents)}`);
      }
      if (r.dueDate) {
        setDue(r.dueDate);
        found.push("vencimento");
      }
      if (r.freeCents !== null) {
        setFree(centsToInput(r.freeCents));
        found.push("limite livre");
      }
      setOptions(r.candidates);
      setNote(
        found.length
          ? {
              ok: true,
              text: `Achei: ${found.join(", ")}. Confira antes de salvar.`,
            }
          : {
              ok: false,
              text: r.candidates.length
                ? "Não achei o total com certeza. Toque no valor certo ou digite."
                : "Não achei os valores nesse arquivo. Digite abaixo.",
            },
      );
    } catch (e) {
      const password = e instanceof PdfPasswordError;
      setNote({
        ok: false,
        text: password
          ? "Esse PDF tem senha. Mande um print da fatura ou digite os valores."
          : "Não consegui ler esse arquivo. Digite os valores abaixo.",
      });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <form action={action} className="mt-5 space-y-5">
      <input type="hidden" name="id" value={id} />

      <div className="rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-4">
        <p className="text-[15px] font-semibold">Ler da fatura</p>
        <p className="mt-0.5 text-sm text-soft">
          Print do app do {institution} ou o PDF da fatura. A leitura é feita no
          seu celular.
        </p>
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
        <button
          type="button"
          disabled={!!busy}
          onClick={() => fileRef.current?.click()}
          className="press mt-3 w-full rounded-xl bg-ink py-3 text-sm font-semibold text-paper disabled:opacity-60"
        >
          {busy ?? "Escolher print ou PDF"}
        </button>
        {note && (
          <p
            className={`mt-3 text-sm ${note.ok ? "text-paid-ink" : "text-soon-ink"}`}
          >
            {note.text}
          </p>
        )}
        {options.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {options.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setAmount(centsToInput(c))}
                className={`money rounded-full border px-3 py-1.5 text-sm ${amount === centsToInput(c) ? "border-ink bg-ink text-paper" : "border-line bg-field"}`}
              >
                {formatBRL(c)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="amount" className={labelClass}>
            Valor da fatura
          </label>
          <input
            id="amount"
            name="amount"
            inputMode="decimal"
            required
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
            required
            value={due}
            onChange={(e) => setDue(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor="free" className={labelClass}>
          Limite livre agora{" "}
          <span className="font-normal text-muted">(opcional)</span>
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

      <p className="text-xs text-muted">
        A fatura entra no Início como conta a pagar desse vencimento. Se você
        atualizar de novo, ela só troca o valor, sem duplicar.
      </p>
      <FormMessage key={state.at} error={state.error} />
      <SubmitButton className="w-full py-3.5 text-[15px]" disabled={!!busy}>
        Salvar fatura
      </SubmitButton>
      {isNew && (
        <Link
          href={`/cartoes/${id}`}
          className="block text-center text-sm text-muted"
        >
          Pular por agora
        </Link>
      )}
    </form>
  );
}
