"use client";

import { useActionState } from "react";
import { setBillAmount } from "../actions";
import type { ActionState } from "../actions";

/** Uma conta sem valor: digita e salva ali mesmo. */
export function AmountRow({ id, name, when }: { id: string; name: string; when: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setBillAmount, {});
  return (
    <li className="rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] p-3.5">
      <form action={action} className="flex items-center gap-3">
        <input type="hidden" name="bill_id" value={id} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{name}</p>
          <p className="text-xs text-muted">{when}</p>
        </div>
        <label className="sr-only" htmlFor={`v-${id}`}>
          Valor de {name}
        </label>
        <input
          id={`v-${id}`}
          name="amount"
          inputMode="decimal"
          placeholder="R$ 0,00"
          autoComplete="off"
          className="money h-11 w-28 rounded-xl border border-veil/10 bg-field px-3 text-right text-[15px] outline-none focus:border-ink"
        />
        <button disabled={pending} className="press h-11 rounded-xl bg-ink px-3.5 text-sm font-semibold text-paper disabled:opacity-60">
          {pending ? "…" : "Salvar"}
        </button>
      </form>
      {state.error && <p className="mt-2 text-xs text-late-ink">{state.error}</p>}
    </li>
  );
}
