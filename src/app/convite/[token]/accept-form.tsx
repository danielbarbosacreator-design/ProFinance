"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { acceptInvite, type AcceptState } from "./actions";

export function AcceptForm({ token, suggestedName }: { token: string; suggestedName: string }) {
  const [state, action] = useActionState<AcceptState, FormData>(acceptInvite, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <div>
        <label htmlFor="display_name" className={labelClass}>
          Como você quer ser chamado(a)?
        </label>
        <input id="display_name" name="display_name" required defaultValue={suggestedName} className={inputClass} />
      </div>
      <FormMessage error={state.error} />
      <SubmitButton className="w-full" pendingText="Entrando…">
        Aceitar convite
      </SubmitButton>
    </form>
  );
}
