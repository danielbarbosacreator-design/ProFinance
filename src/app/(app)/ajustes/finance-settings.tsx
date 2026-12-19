"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import type { Environment } from "@/lib/finance/calc";
import { addEnvironment, saveEnvironmentBalance, saveGoal, type SettingsState } from "./actions";

const KIND_LABEL = { personal: "Pessoal / familiar", business: "Negócio", other: "Outra atividade" } as const;

export function BalanceForm({ env, today }: { env: Environment; today: string }) {
  const [state, action] = useActionState<SettingsState, FormData>(saveEnvironmentBalance, {});
  const value =
    env.openingBalanceCents === null
      ? ""
      : `${env.openingBalanceCents < 0 ? "-" : ""}${(Math.abs(env.openingBalanceCents) / 100).toFixed(2).replace(".", ",")}`;
  return (
    <form action={action} className="space-y-2 py-3">
      <input type="hidden" name="environment_id" value={env.id} />
      <div className="flex items-baseline justify-between">
        <p className="font-medium">{env.name}</p>
        <p className="text-xs text-muted">{KIND_LABEL[env.kind]}</p>
      </div>
      <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
        <label className="text-xs text-muted">
          Saldo em conta
          <input name="balance" inputMode="decimal" defaultValue={value} placeholder="Não informado" className={`${inputClass} money mt-1 py-2`} />
        </label>
        <label className="text-xs text-muted">
          em
          <input name="balance_on" type="date" defaultValue={env.openingBalanceOn ?? today} className={`${inputClass} mt-1 py-2`} />
        </label>
        <SubmitButton variant="ghost" className="py-2">
          Salvar
        </SubmitButton>
      </div>
      <FormMessage error={state.error} success={state.savedAt ? "Saldo salvo." : null} />
    </form>
  );
}

export function NewEnvironmentForm() {
  const [state, action] = useActionState<SettingsState, FormData>(addEnvironment, {});
  return (
    <form key={state.savedAt ?? 0} action={action} className="space-y-2 pt-3">
      <p className="text-sm font-medium">Novo ambiente</p>
      <div className="grid grid-cols-[1fr_auto_auto] gap-2">
        <input name="name" required maxLength={40} placeholder="Ex.: Vency" className={`${inputClass} py-2`} />
        <select name="kind" defaultValue="business" className={`${inputClass} py-2`}>
          <option value="business">Negócio</option>
          <option value="other">Outra atividade</option>
          <option value="personal">Pessoal</option>
        </select>
        <SubmitButton variant="ghost" className="py-2">
          Criar
        </SubmitButton>
      </div>
      <FormMessage error={state.error} />
    </form>
  );
}

export function GoalForm({ environments, today }: { environments: Environment[]; today: string }) {
  const [state, action] = useActionState<SettingsState, FormData>(saveGoal, {});
  return (
    <form key={state.savedAt ?? 0} action={action} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass} htmlFor="starts_on">
            De
          </label>
          <input id="starts_on" name="starts_on" type="date" required defaultValue={today} className={inputClass} />
        </div>
        <div>
          <label className={labelClass} htmlFor="ends_on">
            Até
          </label>
          <input id="ends_on" name="ends_on" type="date" required className={inputClass} />
        </div>
        <div>
          <label className={labelClass} htmlFor="min">
            Mínimo por dia
          </label>
          <input id="min" name="min" inputMode="decimal" required placeholder="0,00" className={`${inputClass} money`} />
        </div>
        <div>
          <label className={labelClass} htmlFor="ideal">
            Ideal por dia
          </label>
          <input id="ideal" name="ideal" inputMode="decimal" required placeholder="0,00" className={`${inputClass} money`} />
        </div>
      </div>
      <div>
        <label className={labelClass} htmlFor="environment_id">
          Lucro de
        </label>
        <select id="environment_id" name="environment_id" className={inputClass} defaultValue="">
          <option value="">Todos os negócios</option>
          {environments
            .filter((e) => e.kind === "business")
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="objective">
          Objetivo
        </label>
        <input id="objective" name="objective" maxLength={200} placeholder="Ex.: quitar as pendências do mês" className={inputClass} />
      </div>
      <FormMessage error={state.error} success={state.savedAt ? "Meta criada." : null} />
      <SubmitButton className="w-full">Criar meta</SubmitButton>
    </form>
  );
}
