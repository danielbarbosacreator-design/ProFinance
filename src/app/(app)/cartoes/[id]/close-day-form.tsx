"use client";

import { useActionState } from "react";
import { setCloseDay, type CloseDayState } from "../actions";

/** "Em que dia esse cartão fecha?" — a pessoa informa uma vez; o banco não manda essa data. */
export function CloseDayForm({ accountId, closeDay }: { accountId: string; closeDay: number | null }) {
  const [state, action, pending] = useActionState<CloseDayState, FormData>(setCloseDay, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="account_id" value={accountId} />
      <label htmlFor="close_day" className="flex-1 text-sm text-soft">
        Fecha todo dia
      </label>
      <input
        key={state.at ?? 0}
        id="close_day"
        name="close_day"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        defaultValue={closeDay ?? ""}
        placeholder="—"
        className="money h-11 w-16 rounded-xl border border-veil/10 bg-field text-center text-[16px] font-semibold outline-none focus:border-ink"
      />
      <button disabled={pending} className="press h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-60">
        {pending ? "…" : "Salvar"}
      </button>
      {state.error && (
        <p role="alert" className="basis-full text-xs text-late-ink">
          {state.error}
        </p>
      )}
    </form>
  );
}
