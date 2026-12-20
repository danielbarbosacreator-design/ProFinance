"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { monthLabel, shortDate } from "@/lib/dates";
import {
  finalKey,
  parseCSV,
  parseOFX,
  parseSpoken,
  parseTextList,
  placeItem,
  tableToItems,
  type DraftItem,
} from "@/lib/import/parse";
import { formatBRL, parseBRL } from "@/lib/money";
import {
  checkImport,
  runImport,
  type ImportItem,
  type ImportResult,
} from "./actions";

export type ImportKind = "print" | "planilha" | "extrato" | "voz";

type Row = DraftItem & {
  id: string;
  on: boolean;
  warn: string | null;
  dup: boolean;
};

const COPY: Record<
  ImportKind,
  { title: string; sub: string; accept: string; button: string; tip: string }
> = {
  print: {
    title: "Importar print",
    sub: "Print ou foto de uma lista: Notas, WhatsApp, papel. A leitura é feita no seu celular, de graça.",
    accept: "image/*",
    button: "Escolher print ou foto",
    tip: 'Uma conta por linha, com o valor: "Luz 238,03 dia 10". Linhas como "Entradas" ou "Contas" dizem o tipo das próximas.',
  },
  planilha: {
    title: "Importar planilha",
    sub: "Excel (.xlsx) ou CSV. Do Google Sheets: Arquivo › Fazer download › .xlsx.",
    accept:
      ".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    button: "Escolher planilha",
    tip: "A primeira linha precisa ter os nomes das colunas: Descrição e Valor. Vencimento, Tipo (entrada/saída), Parcela e Obs são opcionais.",
  },
  voz: {
    title: "Falar",
    sub: "Diga uma conta ou entrada por frase. Antes de salvar, você confere tudo.",
    accept: "",
    button: "",
    tip: 'Exemplos: "Conta de luz 238 reais dia 10." "Recebi 5 mil do Pro Creator." "Notebook 450 reais parcela 4 de 10."',
  },
  extrato: {
    title: "Importar extrato",
    sub: "Arquivo OFX ou CSV exportado do app ou site do banco.",
    accept: ".ofx,.qfx,.csv,.txt,.xlsx",
    button: "Escolher extrato",
    tip: "Cada lançamento entra como pago (ou recebido) na data do extrato. Pagamento de fatura e aplicações começam desmarcados para não contar duas vezes.",
  },
};

const KIND_LABEL: Record<ImportKind, string> = {
  print: "Print",
  planilha: "Planilha",
  extrato: "Extrato",
  voz: "Falado",
};

function monthsAround(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - 3 + i, 1));
    return d.toISOString().slice(0, 10);
  });
}

/** Chaves finais, com #2, #3… quando a mesma linha aparece mais de uma vez no mesmo arquivo. */
function keysFor(
  rows: Row[],
  month: string,
): Map<
  string,
  { key: string; referenceMonth: string; dueDate: string | null }
> {
  const seen = new Map<string, number>();
  const out = new Map<
    string,
    { key: string; referenceMonth: string; dueDate: string | null }
  >();
  for (const r of rows) {
    const place = placeItem(r, month);
    const base = finalKey(r, place.referenceMonth);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.set(r.id, {
      key: n > 1 ? `${base}#${n}`.slice(0, 240) : base,
      ...place,
    });
  }
  return out;
}

async function fileText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buf);
  // CSV de banco às vezes vem em Windows-1252 (acentos viram �)
  return utf8.includes("\uFFFD")
    ? new TextDecoder("windows-1252").decode(buf)
    : utf8;
}

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult:
    | ((e: {
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const noSubscribe = () => () => {};

/** Microfone do próprio app (quando o celular deixa). Senão, o microfone do teclado resolve. */
function VoiceInput({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (v: string) => void;
  onDone: () => void;
}) {
  const supported = useSyncExternalStore(
    noSubscribe,
    () => recognitionCtor() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    setProblem(null);
    const base = value.trim() ? `${value.trim()}. ` : "";
    const r = new Ctor();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) {
        said += e.results[i][0].transcript + (e.results[i].isFinal ? ". " : "");
      }
      onChange(base + said);
    };
    r.onerror = (e) => {
      setListening(false);
      setProblem(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "O iPhone não deixou o app usar o microfone. Toque no campo e use o microfone do teclado."
          : "O microfone do app não funcionou aqui. Toque no campo e use o microfone do teclado.",
      );
      area.current?.focus();
    };
    r.onend = () => setListening(false);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setProblem(
        "O microfone do app não abriu. Toque no campo e use o microfone do teclado.",
      );
    }
  }

  function stop() {
    rec.current?.stop();
    setListening(false);
  }

  return (
    <div className="mt-5">
      {supported && (
        <button
          type="button"
          onClick={listening ? stop : start}
          aria-pressed={listening}
          className={`press mx-auto flex h-24 w-24 items-center justify-center rounded-full transition ${listening ? "bg-late text-paper shadow-[0_0_0_10px_rgb(255_90_90/0.18)]" : "bg-ink text-paper"}`}
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {listening ? (
              <rect x="7" y="7" width="10" height="10" rx="2" />
            ) : (
              <path d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3" />
            )}
          </svg>
          <span className="sr-only">{listening ? "Parar" : "Falar"}</span>
        </button>
      )}
      {supported && (
        <p className="mt-3 text-center text-sm text-soft">
          {listening ? "Ouvindo… toque para parar" : "Toque e fale"}
        </p>
      )}
      {problem && (
        <p
          role="alert"
          className="mt-3 rounded-[14px] bg-soon-soft px-3.5 py-2.5 text-sm text-soon-ink"
        >
          {problem}
        </p>
      )}
      <textarea
        ref={area}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={5}
        placeholder={
          supported
            ? "O que você falar aparece aqui. Dá para corrigir digitando."
            : "Toque aqui e use o microfone do teclado para falar."
        }
        className="mt-4 w-full resize-none rounded-[16px] border border-veil/10 bg-field px-3.5 py-3 text-[16px] outline-none placeholder:text-muted/70 focus:border-ink"
      />
      <p className="mt-2 px-1 text-xs text-muted">
        {supported
          ? "Se nada aparecer, toque no campo e use o microfone do teclado do celular."
          : "O microfone do teclado entende bem português. Uma conta ou entrada por frase."}
      </p>
      <button
        type="button"
        disabled={!value.trim() || listening}
        onClick={onDone}
        className="press mt-4 h-14 w-full rounded-[18px] bg-ink font-semibold text-paper disabled:opacity-40"
      >
        Conferir
      </button>
    </div>
  );
}

export function Importer({
  kind,
  environments,
  defaultEnvironment,
  month,
  today,
}: {
  kind: ImportKind;
  environments: { id: string; name: string }[];
  defaultEnvironment: string;
  month: string;
  today: string;
}) {
  const copy = COPY[kind];
  const [step, setStep] = useState<"pick" | "reading" | "review" | "done">(
    "pick",
  );
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [source, setSource] = useState("");
  const [chosenMonth, setChosenMonth] = useState(month);
  const [env, setEnv] = useState(defaultEnvironment);
  const [editing, setEditing] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [result, setResult] = useState<
    (ImportResult & { selectedCents: number; firstMonth: string }) | null
  >(null);
  const [saving, startSaving] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  async function recheck(list: Row[], m: string) {
    const keys = keysFor(list, m);
    try {
      const hits = await checkImport(
        list.map((r) => ({
          key: keys.get(r.id)!.key,
          direction: r.direction,
          description: r.description,
          amountCents: r.amountCents,
          referenceMonth: keys.get(r.id)!.referenceMonth,
        })),
      );
      setRows((prev) =>
        prev.map((r) => {
          const k = keysFor(prev, m).get(r.id)!.key;
          const hit = hits[k];
          if (hit)
            return {
              ...r,
              on: false,
              dup: true,
              warn: "Já está no app · não duplica",
            };
          if (r.dup) return { ...r, dup: false, on: !r.off, warn: offWarn(r) };
          return r;
        }),
      );
    } catch {
      // sem a checagem, a chave de importação ainda impede duplicar
    }
  }

  function offWarn(r: DraftItem): string | null {
    if (r.off === "interno")
      return "Movimento entre suas contas · não precisa entrar";
    if (r.off === "sem_valor")
      return 'Sem valor · entra como "a informar" se marcar';
    if (r.off === "pago") return "Já paga · aqui só cria a conta";
    return null;
  }

  async function startReview(items: DraftItem[], label: string) {
    if (!items.length) {
      setError(
        kind === "print"
          ? "Não consegui ler itens nesse print. Tente um print mais nítido, ou cole o texto."
          : kind === "voz"
            ? 'Não entendi uma conta com valor. Fale assim: "Conta de luz 238 reais dia 10".'
            : "Não encontrei itens nesse arquivo.",
      );
      setStep("pick");
      return;
    }
    if (items.length > 500) {
      setError(
        "O arquivo tem mais de 500 lançamentos. Exporte um período menor.",
      );
      setStep("pick");
      return;
    }
    const list: Row[] = items.map((it, i) => ({
      ...it,
      id: String(i),
      on: !it.off,
      dup: false,
      warn: offWarn(it),
    }));
    setRows(list);
    setSource(label);
    setEditing(null);
    setStep("review");
    void recheck(list, chosenMonth);
  }

  async function handleFile(file: File) {
    setError(null);
    setProgress(0);
    setStep("reading");
    try {
      const name = file.name.toLowerCase();
      if (kind === "print") {
        const { readImageText } = await import("@/lib/import/ocr");
        const text = await readImageText(file, setProgress);
        await startReview(
          parseTextList(text, today),
          `${KIND_LABEL[kind]} · ${file.name}`,
        );
        return;
      }
      if (name.endsWith(".xlsx") || file.type.includes("spreadsheetml")) {
        const readXlsxFile = (await import("read-excel-file/browser")).default;
        const sheets = await readXlsxFile(file);
        let firstError = "Não encontrei itens nessa planilha.";
        for (const sheet of sheets) {
          const r = tableToItems(sheet.data, {
            statement: kind === "extrato",
            today,
            source: file.name,
          });
          if (r.items.length) {
            await startReview(
              r.items,
              `${KIND_LABEL[kind]} · ${file.name}${sheets.length > 1 ? ` · aba ${sheet.sheet}` : ""}`,
            );
            return;
          }
          if (r.error) firstError = r.error;
        }
        setError(firstError);
        setStep("pick");
        return;
      }
      const text = await fileText(file);
      if (
        name.endsWith(".ofx") ||
        name.endsWith(".qfx") ||
        /<OFX>/i.test(text)
      ) {
        const r = parseOFX(text, today);
        if (r.error) throw new Error(r.error);
        await startReview(r.items, `${KIND_LABEL[kind]} · ${file.name}`);
        return;
      }
      const r = tableToItems(parseCSV(text), {
        statement: kind === "extrato",
        today,
        source: file.name,
      });
      if (r.error) throw new Error(r.error);
      await startReview(r.items, `${KIND_LABEL[kind]} · ${file.name}`);
    } catch (e) {
      setError(
        e instanceof Error && e.message && !e.message.includes("sem_canvas")
          ? e.message
          : "Não consegui ler esse arquivo.",
      );
      setStep("pick");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function update(id: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function save() {
    const chosen = rows.filter((r) => r.on);
    if (!chosen.length) return;
    const keys = keysFor(rows, chosenMonth);
    const items: ImportItem[] = chosen.map((r) => {
      const k = keys.get(r.id)!;
      return {
        key: k.key,
        direction: r.direction,
        description: r.description,
        amountCents: r.amountCents,
        referenceMonth: k.referenceMonth,
        dueDate: k.dueDate,
        installmentNumber: r.installment?.n ?? null,
        installmentTotal: r.installment?.of ?? null,
        notes: r.notes,
        paidOn: r.paidOn,
      };
    });
    const selectedCents = items.reduce((s, i) => s + (i.amountCents ?? 0), 0);
    const firstMonth = items.map((i) => i.referenceMonth).sort()[0];
    startSaving(async () => {
      const res = await runImport(env, items);
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      setResult({ ...res, selectedCents, firstMonth });
      setStep("done");
    });
  }

  function reset() {
    setRows([]);
    setResult(null);
    setError(null);
    setPasted("");
    setStep("pick");
  }

  // ---------- telas ----------

  if (step === "done" && result) {
    const ok =
      result.insertedCents + result.skippedCents === result.selectedCents;
    return (
      <section className="rise mt-6 text-center">
        <span className="pop-in mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-paid-soft text-paid-ink">
          <svg
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
        </span>
        <h1 className="mt-4 text-2xl font-semibold">Importação concluída</h1>
        <p className="mt-2 text-soft">
          Entraram <b className="text-ink">{result.inserted}</b>{" "}
          {result.inserted === 1 ? "item" : "itens"} ·{" "}
          <span className="money">{formatBRL(result.insertedCents)}</span>
        </p>
        {result.skipped > 0 && (
          <p className="mt-1 text-sm text-muted">
            {result.skipped} já {result.skipped === 1 ? "estava" : "estavam"} no
            app e não {result.skipped === 1 ? "duplicou" : "duplicaram"}.
          </p>
        )}
        <p
          className={`mx-auto mt-4 inline-block rounded-full px-3 py-1.5 text-sm ${ok ? "bg-paid-soft text-paid-ink" : "bg-late-soft text-late-ink"}`}
        >
          {ok
            ? `✓ Totais conferidos: ${formatBRL(result.selectedCents)}`
            : `Os totais não bateram: marcado ${formatBRL(result.selectedCents)}, gravado ${formatBRL(result.insertedCents + result.skippedCents)}`}
        </p>
        <div className="mt-8 space-y-2.5">
          <Link
            href={`/painel?mes=${result.firstMonth.slice(0, 7)}`}
            className="press flex h-14 items-center justify-center rounded-[18px] bg-ink font-semibold text-paper"
          >
            Ver no Início
          </Link>
          <button
            type="button"
            onClick={reset}
            className="press h-12 w-full rounded-[16px] text-sm text-soft"
          >
            Importar outro
          </button>
        </div>
      </section>
    );
  }

  if (step === "review") {
    const chosen = rows.filter((r) => r.on);
    const inCents = chosen
      .filter((r) => r.direction === "receivable")
      .reduce((s, r) => s + (r.amountCents ?? 0), 0);
    const outCents = chosen
      .filter((r) => r.direction === "payable")
      .reduce((s, r) => s + (r.amountCents ?? 0), 0);
    const undated = rows.some((r) => !r.date);
    return (
      <section className="mt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold">Conferir importação</h1>
            <p className="mt-0.5 truncate text-xs text-muted">{source}</p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="press mt-1 shrink-0 rounded-full bg-veil/[0.06] px-3.5 py-1.5 text-sm text-soft"
          >
            Cancelar
          </button>
        </div>

        <div className="mt-4 rounded-[22px] border border-veil/[0.08] bg-veil/[0.05] p-4">
          <p className="font-semibold">
            {rows.length}{" "}
            {rows.length === 1 ? "item encontrado" : "itens encontrados"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-soft">
            Confira os valores. Toque num item para corrigir antes de salvar.
            {kind === "extrato"
              ? " Cada lançamento entra como pago ou recebido na data do extrato."
              : " Nada entra como pago: você marca depois, quando pagar."}
          </p>
          {(undated || environments.length > 1) && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {undated && (
                <label className="block text-xs text-muted">
                  Itens sem data entram em
                  <select
                    value={chosenMonth}
                    onChange={(e) => {
                      setChosenMonth(e.target.value);
                      void recheck(rows, e.target.value);
                    }}
                    className="mt-1 h-11 w-full rounded-xl border border-veil/10 bg-field px-3 text-[15px] text-ink"
                  >
                    {monthsAround(month).map((m) => (
                      <option key={m} value={m}>
                        {monthLabel(m)} de {m.slice(0, 4)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {environments.length > 1 && (
                <label className="block text-xs text-muted">
                  Entram em
                  <select
                    value={env}
                    onChange={(e) => setEnv(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-veil/10 bg-field px-3 text-[15px] text-ink"
                  >
                    {environments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </div>

        <div className="mt-3 flex justify-end gap-4 px-1 text-[13px]">
          <button
            type="button"
            className="text-soft"
            onClick={() =>
              setRows((p) => p.map((r) => (r.dup ? r : { ...r, on: true })))
            }
          >
            Marcar todos
          </button>
          <button
            type="button"
            className="text-soft"
            onClick={() => setRows((p) => p.map((r) => ({ ...r, on: false })))}
          >
            Desmarcar todos
          </button>
        </div>

        <ul className="mt-2 space-y-2">
          {rows.map((r) => (
            <ReviewRow
              key={r.id}
              row={r}
              editing={editing === r.id}
              onEdit={() => setEditing(editing === r.id ? null : r.id)}
              onChange={(p) => update(r.id, p)}
            />
          ))}
        </ul>

        <div className="sticky bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-20 mt-4 rounded-[22px] border border-veil/[0.08] bg-paper/95 p-3.5 shadow-[0_-8px_30px_rgb(0_0_0/0.35)] backdrop-blur">
          {error && (
            <p
              role="alert"
              className="mb-2 rounded-[14px] bg-late-soft px-3.5 py-2.5 text-sm text-late-ink"
            >
              {error}
            </p>
          )}
          <div className="flex items-baseline justify-between px-1">
            <span className="text-[13px] text-soft">Vai entrar no app</span>
            <span className="money text-right text-[15px] font-semibold">
              {inCents > 0 && (
                <span className="text-paid-ink">+{formatBRL(inCents)}</span>
              )}
              {inCents > 0 && outCents > 0 && (
                <span className="text-muted"> · </span>
              )}
              {outCents > 0 && <span>−{formatBRL(outCents)}</span>}
              {inCents === 0 && outCents === 0 && (
                <span className="text-muted">{formatBRL(0)}</span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={save}
            disabled={!chosen.length || saving}
            className="press mt-2.5 flex h-14 w-full items-center justify-center gap-2 rounded-[18px] bg-ink font-semibold text-paper disabled:opacity-50"
          >
            {saving && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-paper/30 border-t-paper"
                aria-hidden="true"
              />
            )}
            {saving
              ? "Salvando…"
              : chosen.length
                ? `Adicionar ${chosen.length} ${chosen.length === 1 ? "item" : "itens"}`
                : "Marque o que vai entrar"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-4">
      <h1 className="text-[22px] font-semibold">{copy.title}</h1>
      <p className="mt-1 text-sm text-soft">{copy.sub}</p>

      {kind === "voz" ? (
        <>
          <VoiceInput
            value={pasted}
            onChange={setPasted}
            onDone={() =>
              startReview(parseSpoken(pasted, today), KIND_LABEL.voz)
            }
          />
          {error && (
            <p
              role="alert"
              className="mt-3 rounded-[14px] bg-late-soft px-3.5 py-2.5 text-sm text-late-ink"
            >
              {error}
            </p>
          )}
          <p className="mt-4 px-1 text-xs leading-relaxed text-muted">
            {copy.tip}
          </p>
        </>
      ) : (
        <>
          <input
            ref={fileRef}
            type="file"
            accept={copy.accept}
            className="sr-only"
            onChange={(e) =>
              e.target.files?.[0] && handleFile(e.target.files[0])
            }
          />

          {step === "reading" ? (
            <div
              className="mt-6 flex flex-col items-center rounded-[24px] border border-veil/[0.08] bg-veil/[0.04] px-5 py-10 text-center"
              aria-live="polite"
            >
              <span
                className="h-8 w-8 animate-spin rounded-full border-[3px] border-veil/15 border-t-ink"
                aria-hidden="true"
              />
              <p className="mt-4 font-semibold">
                {kind === "print"
                  ? `Lendo o print…${progress > 0 ? ` ${Math.round(progress * 100)}%` : ""}`
                  : "Lendo o arquivo…"}
              </p>
              {kind === "print" && (
                <p className="mt-1 text-xs text-muted">
                  Na primeira vez o leitor é baixado, leva alguns segundos.
                </p>
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="press mt-5 flex h-[120px] w-full flex-col items-center justify-center gap-2 rounded-[24px] border-[1.5px] border-dashed border-veil/20 bg-veil/[0.03]"
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                </svg>
                <span className="font-semibold">{copy.button}</span>
              </button>
              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-[14px] bg-late-soft px-3.5 py-2.5 text-sm text-late-ink"
                >
                  {error}
                </p>
              )}
              <p className="mt-3 px-1 text-xs leading-relaxed text-muted">
                {copy.tip}
              </p>

              {kind === "print" && (
                <div className="mt-6 rounded-[22px] border border-veil/[0.08] bg-veil/[0.04] p-4">
                  <p className="font-semibold">Ou cole o texto</p>
                  <p className="mt-1 text-xs text-muted">
                    No iPhone: abra o print, toque e segure no texto, Copiar.
                    Fica mais preciso que a leitura da imagem.
                  </p>
                  <textarea
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                    rows={5}
                    placeholder={
                      "Entradas\nPro Creator 5000\nContas\nLuz 238,03 dia 10"
                    }
                    className="mt-3 w-full resize-none rounded-[14px] border border-veil/10 bg-field px-3.5 py-3 text-[15px] outline-none placeholder:text-muted/70 focus:border-ink"
                  />
                  <button
                    type="button"
                    disabled={!pasted.trim()}
                    onClick={() =>
                      startReview(parseTextList(pasted, today), "Texto colado")
                    }
                    className="press mt-2 h-12 w-full rounded-[16px] bg-ink font-semibold text-paper disabled:opacity-40"
                  >
                    Ler texto
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function ReviewRow({
  row,
  editing,
  onEdit,
  onChange,
}: {
  row: Row;
  editing: boolean;
  onEdit: () => void;
  onChange: (p: Partial<Row>) => void;
}) {
  const isIn = row.direction === "receivable";
  const when = row.date
    ? shortDate(row.date)
    : row.day
      ? `dia ${row.day}`
      : "sem data";
  const info = [
    isIn ? "Entrada" : "Saída",
    when,
    row.installment
      ? `parcela ${row.installment.n}/${row.installment.of}`
      : null,
    row.paidOn ? (isIn ? "recebida" : "paga") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li
      className={`rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] transition-opacity ${row.on ? "" : "opacity-60"}`}
    >
      <div className="flex items-center gap-3 px-3.5 py-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={row.on}
          aria-label={`Importar ${row.description}`}
          onClick={() => onChange({ on: !row.on })}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-[1.5px] ${row.on ? "border-ink bg-ink text-paper" : "border-veil/25"}`}
        >
          {row.on && (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="min-w-0 flex-1 text-left"
          aria-expanded={editing}
        >
          <span className="block truncate text-[15px] font-medium">
            {row.description}
          </span>
          <span
            className={`mt-0.5 block truncate text-xs ${row.warn ? "text-soon-ink" : "text-muted"}`}
          >
            {row.warn ?? info}
          </span>
        </button>
        <button
          type="button"
          onClick={onEdit}
          className={`money shrink-0 text-[15px] font-semibold ${isIn ? "text-paid-ink" : ""}`}
        >
          {row.amountCents === null
            ? "—"
            : `${isIn ? "+" : ""}${formatBRL(row.amountCents)}`}
        </button>
      </div>
      {editing && <RowEditor row={row} onChange={onChange} onDone={onEdit} />}
    </li>
  );
}

function RowEditor({
  row,
  onChange,
  onDone,
}: {
  row: Row;
  onChange: (p: Partial<Row>) => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(
    row.amountCents === null
      ? ""
      : (row.amountCents / 100).toFixed(2).replace(".", ","),
  );
  const bad = amount.trim() !== "" && parseBRL(amount) === null;
  return (
    <div className="space-y-2.5 border-t border-veil/[0.06] px-3.5 pb-3.5 pt-3">
      <input
        value={row.description}
        onChange={(e) =>
          onChange({ description: e.target.value.slice(0, 120) })
        }
        aria-label="Descrição"
        className="h-11 w-full rounded-xl border border-veil/10 bg-field px-3 text-[15px] outline-none focus:border-ink"
      />
      <div className="flex gap-2">
        <input
          value={amount}
          inputMode="decimal"
          placeholder="Valor (vazio = a informar)"
          aria-label="Valor"
          onChange={(e) => {
            setAmount(e.target.value);
            const v =
              e.target.value.trim() === "" ? null : parseBRL(e.target.value);
            if (e.target.value.trim() === "" || v !== null)
              onChange({
                amountCents: v,
                off:
                  v === null
                    ? row.off
                    : row.off === "sem_valor"
                      ? undefined
                      : row.off,
              });
          }}
          className={`money h-11 min-w-0 flex-1 rounded-xl border bg-field px-3 text-[15px] outline-none focus:border-ink ${bad ? "border-late" : "border-veil/10"}`}
        />
        <div
          className="flex h-11 shrink-0 rounded-xl bg-veil/[0.06] p-1 text-[13px] font-medium"
          role="group"
          aria-label="Tipo"
        >
          {(["payable", "receivable"] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={row.direction === d}
              onClick={() => onChange({ direction: d })}
              className={`rounded-lg px-3 ${row.direction === d ? "bg-ink text-paper" : "text-soft"}`}
            >
              {d === "payable" ? "Saída" : "Entrada"}
            </button>
          ))}
        </div>
      </div>
      {row.paidOn === null && row.amountCents === null && (
        <p className="text-xs text-muted">
          Sem valor, entra como &quot;a informar&quot;.
        </p>
      )}
      <button
        type="button"
        onClick={onDone}
        className="press h-10 w-full rounded-xl bg-veil/[0.08] text-sm font-medium"
      >
        Pronto
      </button>
    </div>
  );
}
