"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { ENTRY_LABELS } from "@/lib/finance/labels";
import { addEntry, type EntryState } from "./actions";


export function EntryForm({
  householdId,
  environmentId,
  today,
  sources,
}: {
  householdId: string;
  environmentId: string;
  today: string;
  sources: string[];
}) {
  const [state, action] = useActionState<EntryState, FormData>(addEntry, {});
  const [type, setType] = useState<keyof typeof ENTRY_LABELS>("revenue");

  return (
    <form key={state.savedAt ?? 0} action={action} className="space-y-3">
      <input type="hidden" name="household_id" value={householdId} />
      <input type="hidden" name="environment_id" value={environmentId} />
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(ENTRY_LABELS) as (keyof typeof ENTRY_LABELS)[]).map((k) => (
          <label
            key={k}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium ${type === k ? "border-ink bg-ink text-white" : "border-line bg-white text-muted"}`}
          >
            <input type="radio" name="type" value={k} checked={type === k} onChange={() => setType(k)} className="sr-only" />
            {ENTRY_LABELS[k]}
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="amount" className={labelClass}>
            Valor
          </label>
          <input id="amount" name="amount" inputMode="decimal" required placeholder="0,00" className={`${inputClass} money`} />
        </div>
        <div>
          <label htmlFor="entry_date" className={labelClass}>
            Data
          </label>
          <input id="entry_date" name="entry_date" type="date" required defaultValue={today} className={inputClass} />
        </div>
      </div>
      <div>
        <label htmlFor="source" className={labelClass}>
          Origem <span className="font-normal text-muted">(opcional)</span>
        </label>
        <input
          id="source"
          name="source"
          list="sources"
          maxLength={60}
          placeholder={type === "revenue" ? "Ex.: Vitalício, Stripe" : type === "ad_spend" ? "Ex.: Meta Ads" : ""}
          className={inputClass}
        />
        <datalist id="sources">
          {sources.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      {type === "revenue" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_recurring" className="h-4 w-4 accent-brand" />
          Receita recorrente (assinatura)
        </label>
      )}
      <FormMessage error={state.error} success={state.savedAt ? "Lançado!" : null} />
      <SubmitButton className="w-full">Lançar</SubmitButton>
    </form>
  );
}
