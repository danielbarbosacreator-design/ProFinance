"use client";

import { useState } from "react";
import { formatBRL } from "@/lib/money";

// Cores validadas (dataviz/validate_palette.js): receitas e despesas passam em CVD e contraste.
const INCOME = "#23926f";
const EXPENSE = "#cf5d3c";

type Row = { label: string; color: string; done: number; planned: number; doneLabel: string; plannedLabel: string };

/** Receitas x despesas do período: realizado (sólido) + previsto (hachurado). */
export function FlowChart({
  received,
  expected,
  paid,
  toPay,
}: {
  received: number;
  expected: number;
  paid: number;
  toPay: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const rows: Row[] = [
    { label: "Receitas", color: INCOME, done: received, planned: expected, doneLabel: "Recebido", plannedLabel: "Previsto" },
    { label: "Despesas", color: EXPENSE, done: paid, planned: toPay, doneLabel: "Pago", plannedLabel: "A pagar" },
  ];
  const max = Math.max(...rows.map((r) => r.done + r.planned), 1);

  return (
    <figure>
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          {rows.map((r) => (
            <pattern key={r.label} id={`hatch-${r.label}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={r.color} opacity="0.22" />
              <line x1="0" y1="0" x2="0" y2="6" stroke={r.color} strokeWidth="2.5" />
            </pattern>
          ))}
        </defs>
      </svg>

      <div className="space-y-4">
        {rows.map((r) => {
          const total = r.done + r.planned;
          return (
            <div key={r.label}>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-medium">{r.label}</span>
                <span className="money font-semibold">{formatBRL(total)}</span>
              </div>
              <div className="flex h-7 w-full gap-[2px]">
                {[
                  { key: `${r.label}-done`, value: r.done, fill: r.color, text: `${r.doneLabel}: ${formatBRL(r.done)}` },
                  { key: `${r.label}-plan`, value: r.planned, fill: `url(#hatch-${r.label})`, text: `${r.plannedLabel}: ${formatBRL(r.planned)}` },
                ]
                  .filter((s) => s.value > 0)
                  .map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      aria-label={`${r.label} — ${s.text}`}
                      onMouseEnter={() => setHover(s.key)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(s.key)}
                      onBlur={() => setHover(null)}
                      className="relative h-full first:rounded-l last:rounded-r focus:outline-none"
                      style={{ width: `${(s.value / max) * 100}%`, minWidth: 4 }}
                    >
                      <svg className="h-full w-full rounded-[inherit]" preserveAspectRatio="none" aria-hidden="true">
                        <rect width="100%" height="100%" fill={s.fill} rx="4" />
                      </svg>
                      {hover === s.key && (
                        <span className="money pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white shadow">
                          {s.text}
                        </span>
                      )}
                    </button>
                  ))}
                {total === 0 && <div className="h-full w-full rounded bg-paper" />}
              </div>
              <p className="money mt-1 text-xs text-muted">
                {r.doneLabel} {formatBRL(r.done)} · {r.plannedLabel.toLowerCase()} {formatBRL(r.planned)}
              </p>
            </div>
          );
        })}
      </div>

      <figcaption className="mt-4 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-ink/70" /> Realizado
        </span>
        <span className="flex items-center gap-1.5">
          <svg className="h-3 w-3 rounded-sm" aria-hidden="true">
            <rect width="12" height="12" fill="url(#hatch-Receitas)" />
          </svg>
          Previsto (ainda não aconteceu)
        </span>
      </figcaption>
    </figure>
  );
}
