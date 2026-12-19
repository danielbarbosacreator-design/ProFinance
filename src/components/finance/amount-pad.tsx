"use client";

import { useState } from "react";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "back"] as const;

function initial(cents: number | null | undefined) {
  if (cents == null) return "";
  const int = Math.floor(cents / 100);
  const dec = cents % 100;
  return dec ? `${int},${String(dec).padStart(2, "0")}` : String(int);
}

function pretty(raw: string) {
  const [int, dec] = raw.split(",");
  const intFmt = (int || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec !== undefined ? `${intFmt},${dec}` : intFmt;
}

/**
 * Valor grande com teclado numérico. Envia o campo `name` como "3150,5".
 * Vazio = "a informar" (o servidor salva sem valor).
 */
export function AmountPad({ name, defaultCents, hint }: { name: string; defaultCents?: number | null; hint?: string }) {
  const [raw, setRaw] = useState(initial(defaultCents));

  function press(k: (typeof KEYS)[number]) {
    setRaw((cur) => {
      if (k === "back") return cur.slice(0, -1);
      if (k === ",") return cur.includes(",") ? cur : (cur || "0") + ",";
      const [int, dec] = cur.split(",");
      if (dec !== undefined) return dec.length >= 2 ? cur : cur + k;
      if (int.length >= 9) return cur;
      return int === "0" ? k : cur + k;
    });
  }

  return (
    <div>
      <input type="hidden" name={name} value={raw} />
      <div className="py-2 text-center" aria-live="polite">
        <p className="text-[52px] font-semibold leading-none tracking-tight [font-feature-settings:normal]">
          <span className="mr-1.5 align-[14px] text-[26px] font-medium text-muted">R$</span>
          {raw ? pretty(raw) : <span className="text-muted/60">0</span>}
          <span className="caret ml-1 inline-block h-11 w-0.5 bg-ink align-[-4px]" aria-hidden="true" />
        </p>
        <p className="mt-2.5 text-xs text-muted">{raw ? hint ?? "" : "Sem valor = fica como “a informar”"}</p>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            aria-label={k === "back" ? "Apagar" : k === "," ? "Vírgula" : k}
            className="press h-[54px] rounded-[18px] border border-white/[0.07] bg-white/[0.05] text-xl font-medium hover:bg-white/[0.08]"
          >
            {k === "back" ? (
              <svg className="mx-auto" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 5H9l-6 7 6 7h12a1 1 0 001-1V6a1 1 0 00-1-1zM17 9l-6 6M11 9l6 6" />
              </svg>
            ) : (
              k
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
