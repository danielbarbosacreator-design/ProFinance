"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { saveSettings, type SettingsState } from "./actions";

type Props = {
  householdName: string;
  displayName: string;
  hasHousehold: boolean;
};

export function SettingsForm({ householdName, displayName, hasHousehold }: Props) {
  const [state, action] = useActionState<SettingsState, FormData>(saveSettings, {});
  return (
    <form action={action} className="space-y-5">
      <div>
        <label htmlFor="display_name" className={labelClass}>
          Seu nome
        </label>
        <input id="display_name" name="display_name" required defaultValue={displayName} className={inputClass} />
      </div>
      {hasHousehold && (
        <div>
          <label htmlFor="household_name" className={labelClass}>
            Nome do espaço
          </label>
          <input id="household_name" name="household_name" defaultValue={householdName} className={inputClass} />
        </div>
      )}
      <FormMessage error={state.error} success={state.savedAt ? "Salvo!" : null} />
      <SubmitButton className="w-full">Salvar</SubmitButton>
    </form>
  );
}
