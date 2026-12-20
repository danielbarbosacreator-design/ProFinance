"use client";

import { useMemo, useRef, useState } from "react";
import { bankColor } from "@/lib/finance/bank-colors";
import { normalize } from "@/lib/import/parse";

// Bancos mais usados primeiro; o resto aparece ao buscar. Qualquer outro nome vale ("Usar …").
const BANKS = [
  "Nubank",
  "Itaú",
  "Bradesco",
  "Santander",
  "Banco do Brasil",
  "Caixa",
  "Inter",
  "C6",
  "Sicredi",
  "Sicoob",
  "Mercado Pago",
  "PicPay",
  "BTG",
  "XP",
  "PagBank",
  "Neon",
  "Banrisul",
  "Will Bank",
  "Agibank",
  "Porto Bank",
  "Safra",
  "BRB",
];
const POPULAR = 5;

function Dot({ bank }: { bank: string }) {
  const color = bankColor(bank);
  return (
    <span
      aria-hidden="true"
      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-veil/15"
      style={{
        background: color ?? "var(--color-veil)",
        opacity: color ? 1 : 0.35,
      }}
    />
  );
}

/** Escolha do banco: um campo de busca com uma lista curta; depois de escolher, só o banco escolhido. */
export function BankPicker({
  value,
  onChange,
  suggested = [],
}: {
  value: string;
  onChange: (bank: string) => void;
  /** Bancos que a pessoa já usa: aparecem primeiro na lista curta. */
  suggested?: string[];
}) {
  const [searching, setSearching] = useState(!value);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...suggested, ...BANKS].filter((b) => {
      const k = normalize(b);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [suggested]);
  const q = normalize(query);
  const results = useMemo(
    () =>
      q ? all.filter((b) => normalize(b).includes(q)) : all.slice(0, POPULAR),
    [q, all],
  );
  const typed = query.trim();
  const exact = all.some((b) => normalize(b) === q);

  function pick(bank: string) {
    onChange(bank);
    setQuery("");
    setSearching(false);
  }

  if (!searching && value) {
    return (
      <button
        type="button"
        onClick={() => {
          setSearching(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
        className="flex w-full items-center gap-3 rounded-xl border border-line bg-field px-3.5 py-3 text-left"
      >
        <Dot bank={value} />
        <span className="min-w-0 flex-1 truncate text-base font-medium">
          {value}
        </span>
        <span className="text-sm text-muted">Trocar</span>
      </button>
    );
  }

  return (
    <div>
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" />
        </svg>
        <input
          ref={inputRef}
          value={query}
          maxLength={40}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (results[0]) pick(results[0]);
            else if (typed) pick(typed);
          }}
          placeholder="Buscar banco"
          aria-label="Buscar banco"
          autoComplete="off"
          className="w-full rounded-xl border border-line bg-field py-3 pl-10 pr-3.5 text-base text-ink outline-none transition placeholder:text-muted/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <ul className="mt-2 divide-y divide-veil/[0.06] overflow-hidden rounded-xl border border-veil/[0.07] bg-veil/[0.03]">
        {results.map((b) => (
          <li key={b}>
            <button
              type="button"
              onClick={() => pick(b)}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left text-[15px] hover:bg-veil/[0.04]"
            >
              <Dot bank={b} />
              <span className="flex-1">{b}</span>
              {value === b && <span className="text-xs text-muted">atual</span>}
            </button>
          </li>
        ))}
        {typed && !exact && results.length === 0 && (
          <li>
            <button
              type="button"
              onClick={() => pick(typed)}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left text-[15px] hover:bg-veil/[0.04]"
            >
              <Dot bank={typed} />
              <span className="flex-1">
                Usar <span className="font-medium">“{typed}”</span>
              </span>
            </button>
          </li>
        )}
      </ul>
      {value && (
        <button
          type="button"
          onClick={() => setSearching(false)}
          className="mt-2 text-sm text-muted"
        >
          Manter {value}
        </button>
      )}
    </div>
  );
}
