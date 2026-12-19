"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { createHousehold, type FormState } from "./actions";

export function CreateHouseholdForm({ suggestedName }: { suggestedName: string }) {
  const [state, action] = useActionState<FormState, FormData>(createHousehold, {});

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="display_name" className={labelClass}>
          Como você quer ser chamado(a)?
        </label>
        <input id="display_name" name="display_name" required defaultValue={suggestedName} className={inputClass} />
      </div>
      <div>
        <label htmlFor="name" className={labelClass}>
          Nome do espaço
        </label>
        <input id="name" name="name" required placeholder="Ex.: Finanças da família" className={inputClass} />
      </div>
      <FormMessage error={state.error} />
      <SubmitButton className="w-full" pendingText="Criando…">
        Criar meu espaço
      </SubmitButton>
    </form>
  );
}
