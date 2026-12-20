"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  quickEnvironments,
  runImport,
  type ImportItem,
} from "@/app/(app)/importar/actions";
import { monthLabel, shortDate, todayISO } from "@/lib/dates";
import {
  finalKey,
  parseSpoken,
  placeItem,
  type DraftItem,
} from "@/lib/import/parse";
import { centsToInput, formatBRL, parseBRL } from "@/lib/money";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort?: () => void;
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

type Phase = "idle" | "listening" | "review" | "saving" | "saved";
type Row = DraftItem & { id: string; on: boolean; amountText: string };

const MIC =
  "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3";

function nextMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

/**
 * Falar direto no "+": toca no microfone e já ouve; ao parar, o que entendeu aparece no próprio painel
 * para uma olhada rápida e um toque em Salvar. Sem abrir outra tela.
 */
export function QuickVoice({
  open,
  close,
  onActive,
}: {
  /** O painel do "+" está aberto (fechou: para o microfone e volta ao começo). */
  open: boolean;
  close: () => void;
  onActive: (on: boolean) => void;
}) {
  const supported = useSyncExternalStore(
    noSubscribe,
    () => recognitionCtor() !== null,
    () => false,
  );
  const [phase, setPhase] = useState<Phase>("idle");
  const [heard, setHeard] = useState("");
  const [interim, setInterim] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [envs, setEnvs] = useState<{ id: string; name: string }[]>([]);
  const [env, setEnv] = useState("");
  // Mês das contas sem data: o atual (definido ao terminar de falar, nunca no desenho do servidor).
  const [thisMonth, setThisMonth] = useState("");
  const [month, setMonth] = useState("");
  const [result, setResult] = useState("");
  const rec = useRef<Recognition | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const said = useRef({ final: "", interim: "" });

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  function reset() {
    try {
      rec.current?.abort?.();
    } catch {}
    rec.current = null;
    go("idle");
    setHeard("");
    setInterim("");
    setProblem(null);
    setRows([]);
    onActive(false);
  }

  // Fechou o painel no meio: para de ouvir e volta ao começo.
  useEffect(() => {
    if (!open && phaseRef.current !== "idle") reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function finish() {
    if (phaseRef.current !== "listening") return;
    const text = `${said.current.final} ${said.current.interim}`.trim();
    const today = todayISO();
    const m = `${today.slice(0, 7)}-01`;
    setThisMonth(m);
    const items = text ? parseSpoken(text, today) : [];
    // "Luz dia 10" falado no dia 20: os dias já passaram neste mês, então é o mês que vem (dá para trocar).
    const days = items.filter((it) => !it.date && it.day).map((it) => it.day!);
    const past =
      days.length > 0 && days.every((d) => d < Number(today.slice(8, 10)));
    setMonth(past ? nextMonth(m) : m);
    setRows(
      items.map((it, i) => ({
        ...it,
        id: String(i),
        on: !it.off,
        amountText: centsToInput(it.amountCents),
      })),
    );
    setHeard(text);
    setInterim("");
    go("review");
    if (!envs.length)
      void quickEnvironments()
        .then((list) => {
          setEnvs(list);
          setEnv((cur) => cur || list[0]?.id || "");
        })
        .catch(() => {});
  }

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    setProblem(null);
    setHeard("");
    setInterim("");
    said.current = { final: "", interim: "" };
    const r = new Ctor();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let fin = "";
      let mid = "";
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += `${t.trim()}. `;
        else mid += t;
      }
      said.current = { final: fin, interim: mid };
      setHeard(fin);
      setInterim(mid);
    };
    r.onerror = (e) => {
      if (e.error === "aborted" || e.error === "no-speech") return;
      setProblem(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "O iPhone não deixou o app usar o microfone."
          : "O microfone não funcionou agora.",
      );
      go("review");
    };
    r.onend = () => finish();
    rec.current = r;
    try {
      r.start();
      go("listening");
      onActive(true);
    } catch {
      setProblem("O microfone não abriu.");
      go("review");
      onActive(true);
    }
  }

  function stop() {
    try {
      rec.current?.stop();
    } catch {}
    // Alguns celulares demoram para avisar que pararam: segue sozinho.
    setTimeout(finish, 700);
  }

  function update(id: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  const chosen = rows.filter((r) => r.on && r.description.trim());
  const undated = rows.some((r) => r.on && !r.date);

  async function save() {
    if (!chosen.length || !env || !month) return;
    go("saving");
    const seen = new Map<string, number>();
    const items: ImportItem[] = chosen.map((r) => {
      const place = placeItem(r, month);
      const base = finalKey(r, place.referenceMonth);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return {
        key: n > 1 ? `${base}#${n}`.slice(0, 240) : base,
        direction: r.direction,
        description: r.description.trim(),
        amountCents: r.amountCents,
        referenceMonth: place.referenceMonth,
        dueDate: place.dueDate,
        installmentNumber: r.installment?.n ?? null,
        installmentTotal: r.installment?.of ?? null,
        notes: r.notes,
        paidOn: r.paidOn,
      };
    });
    const res = await runImport(env, items).catch(() => null);
    if (!res || res.error) {
      setProblem(res?.error ?? "Não foi possível salvar. Tente de novo.");
      go("review");
      return;
    }
    setResult(
      res.inserted === 0
        ? "Já estava no Início."
        : res.inserted === 1
          ? "1 lançamento no Início."
          : `${res.inserted} lançamentos no Início.`,
    );
    go("saved");
    setTimeout(() => {
      close();
      reset();
    }, 1300);
  }

  // Sem microfone do app (alguns navegadores): o falar antigo, com o microfone do teclado.
  if (phase === "idle") {
    const row = (
      <>
        <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-veil/10">
          <Icon d={MIC} size={18} />
        </span>
        <span className="min-w-0 flex-1 text-left">
          <span className="block font-semibold">Falar</span>
          <span className="block text-xs text-muted">
            &quot;Luz 180 dia 10, internet 120 dia 15&quot;
          </span>
        </span>
      </>
    );
    return supported ? (
      <button
        type="button"
        onClick={start}
        className="press mt-2.5 flex w-full items-center gap-3 rounded-[22px] border border-veil/10 bg-veil/5 p-3.5"
      >
        {row}
        <span className="text-muted" aria-hidden="true">
          <Icon d={MIC} size={16} />
        </span>
      </button>
    ) : (
      <Link
        href="/importar?tipo=voz"
        transitionTypes={["nav-forward"]}
        onClick={close}
        className="press mt-2.5 flex items-center gap-3 rounded-[22px] border border-veil/10 bg-veil/5 p-3.5"
      >
        {row}
        <span className="text-muted" aria-hidden="true">
          ›
        </span>
      </Link>
    );
  }

  if (phase === "listening") {
    return (
      <div key="listening" className="rise mt-3 text-center">
        <p className="text-sm text-soft">
          Fale suas contas, uma depois da outra
        </p>
        <button
          type="button"
          onClick={stop}
          aria-label="Parar e conferir"
          className="press relative mx-auto mt-6 flex h-24 w-24 items-center justify-center rounded-full bg-late text-white"
        >
          <span
            aria-hidden="true"
            className="voice-ring absolute inset-0 rounded-full bg-late"
          />
          <span
            aria-hidden="true"
            className="voice-ring voice-ring-2 absolute inset-0 rounded-full bg-late"
          />
          <span
            aria-hidden="true"
            className="voice-ring voice-ring-3 absolute inset-0 rounded-full bg-late"
          />
          <span
            className="relative flex h-8 items-center gap-1"
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="voice-bar block h-8 w-1.5 rounded-full bg-white"
                style={{ animationDelay: `${i * 0.12}s` }}
              />
            ))}
          </span>
        </button>
        <p className="mt-4 text-xs text-muted">Toque para parar</p>
        <p
          className="mx-auto mt-4 min-h-[4.5rem] max-w-sm text-[17px] leading-snug"
          aria-live="polite"
        >
          {heard || interim ? (
            <>
              {heard}
              <span className="text-muted">{interim}</span>
            </>
          ) : (
            <span className="text-muted">Ouvindo…</span>
          )}
        </p>
      </div>
    );
  }

  if (phase === "saved" || phase === "saving") {
    return (
      <div
        key="saved"
        className="rise mt-6 flex flex-col items-center py-6 text-center"
      >
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-paid-soft text-paid-ink">
          {phase === "saved" ? (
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
          ) : (
            <span
              className="voice-bar block h-6 w-1.5 rounded-full bg-paid-ink"
              aria-hidden="true"
            />
          )}
        </span>
        <p className="mt-4 text-lg font-semibold">
          {phase === "saved" ? "Salvo" : "Salvando…"}
        </p>
        {phase === "saved" && (
          <p className="mt-1 text-sm text-soft">{result}</p>
        )}
      </div>
    );
  }

  // Conferir: o que entendeu, para salvar com um toque.
  return (
    <div key="review" className="rise mt-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {rows.length
            ? rows.length === 1
              ? "Entendi 1 lançamento"
              : `Entendi ${rows.length} lançamentos`
            : "Não entendi"}
        </h2>
        <button
          type="button"
          onClick={start}
          className="press flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-soft"
        >
          <Icon d={MIC} size={15} />
          Falar de novo
        </button>
      </div>
      {problem && (
        <p
          role="alert"
          className="mt-3 rounded-[14px] bg-soon-soft px-3.5 py-2.5 text-sm text-soon-ink"
        >
          {problem}{" "}
          <Link
            href="/importar?tipo=voz"
            onClick={close}
            className="font-semibold underline underline-offset-2"
          >
            Usar o microfone do teclado
          </Link>
        </p>
      )}
      {!rows.length && !problem && (
        <p className="mt-2 text-sm text-soft">
          {heard ? (
            <>
              Ouvi: <span className="text-ink">“{heard}”</span>. Fale o nome e o
              valor, assim: “Luz 180 dia 10”.
            </>
          ) : (
            "Não ouvi nada. Toque em Falar de novo e fale o nome e o valor."
          )}
        </p>
      )}

      {rows.length > 0 && (
        <>
          {(undated || envs.length > 1) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {undated &&
                [thisMonth, nextMonth(thisMonth)].map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={month === m}
                    onClick={() => setMonth(m)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition ${month === m ? "border-ink bg-ink text-paper" : "border-line text-soft"}`}
                  >
                    {monthLabel(m)}
                  </button>
                ))}
              {envs.length > 1 &&
                envs.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={env === e.id}
                    onClick={() => setEnv(e.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${env === e.id ? "border-ink bg-ink text-paper" : "border-line text-soft"}`}
                  >
                    {e.name}
                  </button>
                ))}
            </div>
          )}
          <ul className="stagger mt-3 max-h-[42vh] space-y-2 overflow-y-auto">
            {rows.map((r) => {
              const place = placeItem(r, month);
              const income = r.direction === "receivable";
              return (
                <li
                  key={r.id}
                  className={`flex items-center gap-3 rounded-[18px] border border-veil/[0.08] bg-veil/[0.05] px-3 py-2.5 transition-opacity ${r.on ? "" : "opacity-45"}`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${income ? "bg-paid-soft text-paid-ink" : "bg-late-soft text-late-ink"}`}
                    aria-hidden="true"
                  >
                    <Icon
                      d={
                        income
                          ? "M12 5v14m0 0l-6-6m6 6l6-6"
                          : "M12 19V5m0 0l-6 6m6-6l6 6"
                      }
                      size={16}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <input
                      value={r.description}
                      onChange={(e) =>
                        update(r.id, { description: e.target.value })
                      }
                      aria-label="Descrição"
                      className="w-full bg-transparent text-[15px] font-medium outline-none"
                    />
                    <span className="block text-xs text-muted">
                      {r.off === "pago"
                        ? "você disse que já pagou · toque em + para incluir"
                        : `${income ? "entrada" : "conta"} · ${place.dueDate ? `vence ${shortDate(place.dueDate)}` : "sem data"}`}
                    </span>
                  </span>
                  <input
                    value={r.amountText}
                    inputMode="decimal"
                    placeholder="valor"
                    aria-label="Valor"
                    onChange={(e) =>
                      update(r.id, {
                        amountText: e.target.value,
                        amountCents: e.target.value.trim()
                          ? parseBRL(e.target.value)
                          : null,
                      })
                    }
                    className="money w-24 bg-transparent text-right text-[15px] font-semibold outline-none placeholder:text-muted"
                  />
                  <button
                    type="button"
                    onClick={() => update(r.id, { on: !r.on })}
                    aria-label={r.on ? "Tirar" : "Incluir"}
                    className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-veil/[0.08] text-muted"
                  >
                    <Icon
                      d={r.on ? "M6 6l12 12M18 6L6 18" : "M12 5v14M5 12h14"}
                      size={14}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={save}
            disabled={!chosen.length || !env}
            className="press mt-4 h-[54px] w-full rounded-[18px] bg-brand text-[15px] font-semibold text-on-brand disabled:opacity-50"
          >
            {chosen.length
              ? `Salvar ${chosen.length === 1 ? "1 lançamento" : `${chosen.length} lançamentos`}${chosen.some((r) => r.amountCents) ? ` · ${formatBRL(chosen.reduce((t, r) => t + (r.amountCents ?? 0), 0))}` : ""}`
              : "Nada para salvar"}
          </button>
        </>
      )}
    </div>
  );
}

function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
