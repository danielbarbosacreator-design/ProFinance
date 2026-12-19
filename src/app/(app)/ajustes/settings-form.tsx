"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { saveSettings, type SettingsState } from "./actions";

type Props = {
  householdName: string;
  displayName: string;
  income: string;
  defaultSplit: "equal" | "proportional" | "custom" | "individual";
  hasHousehold: boolean;
};

export function SettingsForm({ householdName, displayName, income, defaultSplit, hasHousehold }: Props) {
  const [state, action] = useActionState<SettingsState, FormData>(saveSettings, {});
  return (
    <form action={action} className="space-y-5">
      <div>
        <label htmlFor="display_name" className={labelClass}>
          Seu nome
        </label>
        <input id="display_name" name="display_name" required defaultValue={displayName} className={inputClass} />
      </div>
      <div>
        <label htmlFor="income" className={labelClass}>
          Sua renda mensal
        </label>
        <input id="income" name="income" inputMode="decimal" defaultValue={income} placeholder="R$ 0,00" className={inputClass} />
        <p className="mt-1.5 text-xs text-muted">
          Só você vê. Usada na divisão proporcional; se um dos dois não informar, a divisão vira meio a meio.
        </p>
      </div>
      {hasHousehold && (
        <div>
          <label htmlFor="household_name" className={labelClass}>
            Nome do espaço
          </label>
          <input id="household_name" name="household_name" defaultValue={householdName} className={inputClass} />
        </div>
      )}
      {hasHousehold && (
        <div>
          <label htmlFor="default_split" className={labelClass}>
            Divisão padrão do casal
          </label>
          <select
            id="default_split"
            name="default_split"
            defaultValue={defaultSplit === "proportional" ? "proportional" : "equal"}
            className={inputClass}
          >
            <option value="equal">Meio a meio</option>
            <option value="proportional">Proporcional à renda</option>
          </select>
        </div>
      )}
      <FormMessage error={state.error} success={state.savedAt ? "Salvo!" : null} />
      <SubmitButton className="w-full">Salvar</SubmitButton>
    </form>
  );
}
