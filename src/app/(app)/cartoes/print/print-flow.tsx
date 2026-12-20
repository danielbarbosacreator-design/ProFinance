"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BankPicker } from "@/components/finance/bank-picker";
import {
  FormMessage,
  SubmitButton,
  inputClass,
  labelClass,
} from "@/components/ui";
import { sameBank } from "@/lib/finance/bank-colors";
import { readScreen, type ScreenRead } from "@/lib/finance/card-bill";
import { fillDue, mergeReads, type PrintRead } from "@/lib/finance/print-merge";
import { readImageText } from "@/lib/import/ocr";
import { shrinkImage } from "@/lib/import/shrink";
import { PdfPasswordError, readPdfText } from "@/lib/import/pdf";
import { centsToInput } from "@/lib/money";
import { saveFromPrint, type FormState } from "../actions";
import { readPrintWithAi } from "../ai-read";
import { PrintGuide } from "../print-guide";

type Existing = {
  id: string;
  kind: "credit" | "bank";
  institution: string;
  ownerId: string;
  dueDay: number | null;
  showBalance: boolean;
};

/**
 * Cadastrar ou atualizar pelo print: a pessoa manda o print da tela do cartão ou da conta (ou o PDF),
 * o app lê no celular, mostra o que achou para conferir e salva. Sem print, a mesma tela vazia.
 * Vários prints de uma vez: lê todos, confere um por um e mostra no fim o que foi salvo.
 */
export function PrintFlow({
  today,
  members,
  environments,
  meId,
  existing,
  startManual,
  startKind,
  aiOn,
}: {
  today: string;
  members: { id: string; name: string }[];
  environments: { id: string; name: string }[];
  meId: string;
  existing: Existing[];
  startManual: boolean;
  startKind: "credit" | "bank";
  /** Leitura com IA ligada no servidor (só o sim/não; a chave nunca vem para o app). */
  aiOn: boolean;
}) {
  const [step, setStep] = useState<"pick" | "check" | "done">(
    startManual ? "check" : "pick",
  );
  // Fila de prints lidos (só quando são vários) e o que já foi salvo.
  const [queue, setQueue] = useState<PrintRead[]>([]);
  const [pos, setPos] = useState(0);
  const [saved, setSaved] = useState<{ text: string; href?: string }[]>([]);
  const batch = queue.length > 1;
  const [state, action] = useActionState<FormState, FormData>(
    async (prev, fd) => {
      const r = await saveFromPrint(prev, fd);
      if (r.done) next(r.done);
      return r;
    },
    {},
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const aiOff = useRef(!aiOn);
  const [viaAi, setViaAi] = useState(false);

  const [kind, setKind] = useState<"credit" | "bank" | "both">(startKind);
  const [bank, setBank] = useState("");
  const [owner, setOwner] = useState(meId);
  const [env, setEnv] = useState(environments[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [limit, setLimit] = useState("");
  const [free, setFree] = useState("");
  const [closeDay, setCloseDay] = useState("");
  // Fechamento lido no print: o vencimento da fatura tem que vir depois dele.
  const [closeOn, setCloseOn] = useState("");
  const [balance, setBalance] = useState("");

  const credit = kind !== "bank";
  const account = kind !== "credit";
  const find = (k: "credit" | "bank", b = bank, o = owner) =>
    existing.find(
      (a) => a.kind === k && a.ownerId === o && sameBank(a.institution, b),
    );
  const match = find(kind === "bank" ? "bank" : "credit");
  const accMatch = kind === "both" ? find("bank") : undefined;
  const badDue = credit && !!amount && !!due && !!closeOn && due <= closeOn;
  const first = (n: string) => n.trim().split(/\s+/)[0] || n;

  function load(p: PrintRead) {
    setKind(p.kind);
    if (p.bank) setBank(p.bank);
    else setBank("");
    setAmount(p.amount);
    setDue(p.due);
    setLimit(p.limit);
    setFree(p.free);
    setCloseDay(p.closeDay);
    setCloseOn(p.closeOn);
    setBalance(p.balance);
    setNote(p.note);
  }

  async function parse(file: File, label: string): Promise<PrintRead[]> {
    const empty: PrintRead = {
      kind,
      bank: "",
      amount: "",
      due: "",
      limit: "",
      free: "",
      closeDay: "",
      closeOn: "",
      balance: "",
      note: { ok: false, text: "" },
    };
    const pdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    try {
      setBusy(`Lendo ${label}…`);
      let r: ScreenRead | null = null;
      if (!pdf && !aiOff.current) {
        // IA primeiro: entende a tela de qualquer banco. Sem chave ou com erro, lê no celular.
        const ai = await shrinkImage(file)
          .then(readPrintWithAi)
          .catch(() => ({ ok: false as const, off: false }));
        if (ai.ok) {
          r = ai.read;
          setViaAi(true);
        } else if (ai.off) aiOff.current = true;
      }
      if (!r) {
        const text = pdf
          ? await readPdfText(file)
          : await readImageText(file, (p) =>
              setBusy(`Lendo ${label}… ${Math.round(p * 100)}%`),
            );
        r = readScreen(text, today);
      }
      const k =
        r.kind ??
        (r.balanceCents !== null && r.amountCents === null ? "bank" : "credit");
      const found =
        k === "bank"
          ? r.balanceCents !== null
          : r.amountCents !== null ||
            r.freeCents !== null ||
            r.limitCents !== null;
      // Tela com conta e cartão juntos (ex.: início do app do banco): os dois na mesma conferência.
      const both = k === "credit" && r.balanceCents !== null;
      return [
        {
          kind: both ? "both" : k,
          bank: r.bank ?? "",
          amount: r.amountCents === null ? "" : centsToInput(r.amountCents),
          due: r.dueDate ?? "",
          limit: r.limitCents === null ? "" : centsToInput(r.limitCents),
          free: r.freeCents === null ? "" : centsToInput(r.freeCents),
          closeDay: r.closeDate ? String(Number(r.closeDate.slice(8, 10))) : "",
          closeOn: r.closeDate ?? "",
          balance:
            k === "bank" || both
              ? r.balanceCents === null
                ? ""
                : centsToInput(r.balanceCents)
              : "",
          note: r.onlyPaid
            ? {
                ok: false,
                text: "Esse print mostra uma fatura já paga. Mande o da próxima fatura.",
              }
            : found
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
        },
      ];
    } catch (e) {
      return [
        {
          ...empty,
          note: {
            ok: false,
            text:
              e instanceof PdfPasswordError
                ? "Esse PDF tem senha. Mande um print da tela."
                : "Não consegui ler esse arquivo. Preencha abaixo.",
          },
        },
      ];
    }
  }

  async function readFiles(files: File[]) {
    setNote(null);
    try {
      setViaAi(false);
      const label = (i: number) =>
        files.length > 1
          ? `${i + 1} de ${files.length}`
          : files[i].type === "application/pdf" ||
              files[i].name.toLowerCase().endsWith(".pdf")
            ? "o PDF"
            : "o print";
      // O primeiro sozinho (descobre se a IA está ligada); com IA, os outros 3 por vez.
      // Sem IA, um por vez: a leitura no celular é pesada.
      const results: PrintRead[][] = new Array(files.length);
      results[0] = await parse(files[0], label(0));
      let cursor = 1;
      const worker = async () => {
        while (cursor < files.length) {
          const i = cursor++;
          results[i] = await parse(files[i], label(i));
        }
      };
      await Promise.all(
        Array.from({ length: aiOff.current ? 1 : 3 }, () => worker()),
      );
      const reads = results.flat();
      const all = mergeReads(reads, today)
        .map((r) => fillDue(r, find("credit", r.bank)?.dueDay ?? null, today))
        .map((r) => hideBalance(r));
      setQueue(all.length > 1 ? all : []);
      setPos(0);
      setSaved([]);
      load(all[0]);
    } finally {
      setBusy(null);
      setStep("check");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  /** Saldo escondido pela pessoa em Cartões: o print não traz o saldo dessa conta. */
  function hideBalance(r: PrintRead): PrintRead {
    if (!r.balance || find("bank", r.bank)?.showBalance !== false) return r;
    const note = `O saldo da conta ${r.bank} está escondido e não vai ser salvo.`;
    return r.kind === "bank"
      ? { ...r, balance: "", note: { ok: false, text: note } }
      : {
          ...r,
          kind: "credit",
          balance: "",
          note: { ok: r.note.ok, text: `${r.note.text} ${note}`.trim() },
        };
  }

  /** Vários prints: guarda o que salvou e passa para o próximo (ou para o resumo). */
  function next(done?: { text: string; href?: string }) {
    if (done) setSaved((s) => [...s, done]);
    const n = pos + 1;
    if (n < queue.length) {
      setPos(n);
      load(queue[n]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      setStep("done");
    }
  }

  const picker = (
    <input
      ref={fileRef}
      type="file"
      multiple
      accept="image/*,application/pdf"
      className="hidden"
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []).slice(0, 8);
        if (files.length) void readFiles(files);
      }}
    />
  );

  if (step === "pick") {
    return (
      <div className="mt-6">
        {picker}
        <PrintGuide />
        <p className="mt-3 text-xs text-muted">
          {aiOn
            ? "Os prints são lidos por IA (Anthropic) só para preencher os campos e não ficam guardados."
            : "Os prints são lidos no seu celular e não ficam guardados."}
        </p>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => fileRef.current?.click()}
          className="press mt-6 w-full rounded-xl bg-brand py-3.5 text-[15px] font-semibold text-on-brand disabled:opacity-60"
        >
          {busy ?? "Escolher prints ou PDF"}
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

  if (step === "done") {
    const skipped = queue.length - saved.length;
    return (
      <div className="mt-6">
        <p className="mb-3 text-lg font-semibold">
          {saved.length ? "Pronto. Isto foi salvo:" : "Nada foi salvo."}
        </p>
        <ul className="space-y-2.5">
          {saved.map((d, i) => (
            <li
              key={i}
              className="flex items-start gap-3 rounded-2xl bg-veil/[0.05] px-4 py-3 text-[15px]"
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${d.href ? "bg-soon-soft text-soon-ink" : "bg-paid-soft text-paid-ink"}`}
              >
                {d.href ? "!" : "✓"}
              </span>
              <span className="min-w-0 flex-1">
                {d.text}
                {d.href && (
                  <Link
                    href={d.href as never}
                    className="mt-1 block text-sm font-semibold underline underline-offset-2"
                  >
                    Conferir agora
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
        {skipped > 0 && (
          <p className="mt-3 text-sm text-muted">
            {skipped === 1 ? "1 print pulado." : `${skipped} prints pulados.`}
          </p>
        )}
        <Link
          href="/cartoes"
          className="press mt-6 block w-full rounded-xl bg-brand py-3.5 text-center text-[15px] font-semibold text-on-brand"
        >
          Ver cartões
        </Link>
      </div>
    );
  }

  return (
    <form key={batch ? pos : "one"} action={action} className="mt-5 space-y-5">
      {picker}
      {batch && <input type="hidden" name="batch" value="1" />}
      {batch && (
        <p className="text-sm font-semibold text-soft">
          Print {pos + 1} de {queue.length}
        </p>
      )}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="institution" value={bank} />
      <input type="hidden" name="owner_id" value={owner} />
      <input type="hidden" name="environment_id" value={env} />

      {note && (
        <p
          className={`rounded-2xl px-4 py-3 text-sm ${note.ok ? "bg-paid-soft text-paid-ink" : "bg-soon-soft text-soon-ink"}`}
        >
          {note.text}
          {viaAi && (
            <span className="mt-1 block text-xs opacity-80">Lido com IA.</span>
          )}
        </p>
      )}

      {kind === "both" ? (
        <p className="text-sm text-soft">
          Conta e cartão do mesmo banco, juntos.
        </p>
      ) : (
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
      )}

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

      {account && kind === "both" && (
        <BalanceField
          label="Saldo em conta"
          value={balance}
          onChange={setBalance}
        />
      )}

      {credit ? (
        <>
          {kind === "both" && (
            <p className="pt-1 text-[15px] font-semibold">Cartão de crédito</p>
          )}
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
                min={
                  closeOn
                    ? new Date(Date.parse(closeOn) + 86400000)
                        .toISOString()
                        .slice(0, 10)
                    : undefined
                }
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
        <BalanceField
          label="Saldo"
          value={balance}
          onChange={setBalance}
          required
        />
      )}

      <p className="text-xs text-muted">
        {!bank
          ? "Escolha o banco para salvar."
          : kind === "both"
            ? match || accMatch
              ? `Vai atualizar o ${bank} (conta e cartão).`
              : `Vai cadastrar o ${bank} (conta e cartão).`
            : match
              ? `Vai atualizar ${credit ? "o cartão" : "a conta"} ${bank} que já está cadastrad${credit ? "o" : "a"}.`
              : `Vai cadastrar ${credit ? "o cartão" : "a conta"} ${bank}.`}
        {credit && amount ? " A fatura entra no Início, sem duplicar." : ""}
      </p>
      {badDue && (
        <p className="rounded-2xl bg-soon-soft px-4 py-3 text-sm text-soon-ink">
          A fatura fecha em {closeOn.slice(8, 10)}/{closeOn.slice(5, 7)}, então
          vence depois disso. Confira o vencimento no app do banco.
        </p>
      )}
      <FormMessage key={state.at} error={state.error} />
      <SubmitButton
        className="w-full py-3.5 text-[15px]"
        disabled={!bank.trim() || !!busy || badDue}
      >
        {batch && pos + 1 < queue.length
          ? "Salvar e ir para o próximo"
          : "Salvar"}
      </SubmitButton>
      {batch ? (
        <button
          type="button"
          onClick={() => next()}
          className="block w-full text-center text-sm text-muted"
        >
          Pular este
        </button>
      ) : (
        <button
          type="button"
          disabled={!!busy}
          onClick={() => fileRef.current?.click()}
          className="block w-full text-center text-sm text-muted"
        >
          {busy ?? "Ler outro print"}
        </button>
      )}
    </form>
  );
}

const PAD = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  ",",
  "0",
  "back",
] as const;

function prettyAmount(raw: string) {
  const [int, dec] = raw.split(",");
  const i = (int || "0")
    .replace(/\./g, "")
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec !== undefined ? `${i},${dec}` : i;
}

/**
 * Saldo da conta: pode ser negativo (cheque especial). O teclado numérico do iPhone não tem menos,
 * então este campo abre o teclado do próprio app, com "+ Positivo" e "− Negativo".
 */
function BalanceField({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const neg = value.trim().startsWith("-");
  const abs = value.trim().replace(/^-\s*/, "");

  function setSign(n: boolean) {
    onChange(n ? `-${abs}` : abs);
  }
  function press(k: (typeof PAD)[number]) {
    let cur = abs.replace(/\./g, "");
    if (k === "back") cur = cur.slice(0, -1);
    else if (k === ",") cur = cur.includes(",") ? cur : (cur || "0") + ",";
    else {
      const [int, dec] = cur.split(",");
      if (dec !== undefined) cur = dec.length >= 2 ? cur : cur + k;
      else if (int.length < 9) cur = int === "0" ? k : cur + k;
    }
    onChange(neg && cur ? `-${cur}` : cur);
  }

  const shown = abs ? `${neg ? "-" : ""}R$ ${prettyAmount(abs)}` : "";
  return (
    <div>
      <input type="hidden" name="balance" value={value} />
      <p className={labelClass}>{label}</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-required={required}
        className={`${inputClass} money flex items-center justify-between text-left ${neg ? "text-late-ink" : ""}`}
      >
        <span className={shown ? "" : "text-muted"}>{shown || "0,00"}</span>
        {neg && (
          <span className="rounded-full bg-late-soft px-2 py-0.5 text-[11px] font-semibold text-late-ink">
            Negativo
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[80]"
            role="dialog"
            aria-label={label}
          >
            <button
              type="button"
              aria-label="Fechar teclado"
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/50"
            />
            <div className="pop-in absolute inset-x-0 bottom-0 mx-auto max-w-xl rounded-t-[32px] border-t border-veil/10 bg-gradient-to-b from-sheet-from to-sheet-to px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <p
                className={`money text-center text-[34px] font-semibold leading-tight ${neg ? "text-late-ink" : ""}`}
                aria-live="polite"
              >
                {shown || "R$ 0"}
              </p>
              <div
                className="mx-auto mt-3 grid max-w-xs grid-cols-2 gap-1 rounded-full bg-veil/[0.06] p-1"
                role="radiogroup"
                aria-label="Sinal do saldo"
              >
                {[
                  { n: false, t: "+ Positivo" },
                  { n: true, t: "− Negativo" },
                ].map((o) => (
                  <button
                    key={o.t}
                    type="button"
                    role="radio"
                    aria-checked={neg === o.n}
                    onClick={() => setSign(o.n)}
                    className={`rounded-full py-2 text-sm font-semibold transition ${neg === o.n ? (o.n ? "bg-late text-white" : "bg-ink text-paper") : "text-muted"}`}
                  >
                    {o.t}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {PAD.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => press(k)}
                    aria-label={
                      k === "back" ? "Apagar" : k === "," ? "Vírgula" : k
                    }
                    className="press h-[52px] rounded-[16px] border border-veil/[0.07] bg-veil/[0.05] text-xl font-medium"
                  >
                    {k === "back" ? "⌫" : k}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="press mt-3 w-full rounded-xl bg-brand py-3.5 text-[15px] font-semibold text-on-brand"
              >
                Pronto
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
