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
          Nome do casal
        </label>
        <input id="name" name="name" required placeholder="Ex.: Ana & Bruno" className={inputClass} />
      </div>
      <div>
        <label htmlFor="income" className={labelClass}>
          Sua renda mensal <span className="font-normal text-muted">(opcional)</span>
        </label>
        <input id="income" name="income" inputMode="decimal" placeholder="R$ 0,00" className={inputClass} />
        <p className="mt-1.5 text-xs text-muted">
          Usada só na divisão proporcional. Seu par não vê o valor, só a proporção da divisão.
        </p>
      </div>
      <FormMessage error={state.error} />
      <SubmitButton className="w-full" pendingText="Criando…">
        Criar nosso espaço
      </SubmitButton>
    </form>
  );
}
