"use client";

import { useActionState, useState } from "react";
import { saveAccount, type FormState } from "@/app/(app)/cartoes/actions";
import {
  FormMessage,
  SubmitButton,
  inputClass,
  labelClass,
} from "@/components/ui";
import { BankPicker } from "@/components/finance/bank-picker";
import { centsToInput } from "@/lib/money";

export type AccountFormValues = {
  id: string;
  kind: "credit" | "bank";
  institution: string;
  ownerId: string;
  environmentId: string | null;
  limitCents: number | null;
  freeCents: number | null;
  closeDay: number | null;
  dueDay: number | null;
  balanceCents: number | null;
};

/** Cadastro rápido de cartão ou conta: banco, de quem e os números que a pessoa sabe de cabeça. */
export function AccountForm({
  kind: initialKind,
  values,
  members,
  environments,
  meId,
}: {
  kind: "credit" | "bank";
  values?: AccountFormValues;
  members: { id: string; name: string }[];
  environments: { id: string; name: string }[];
  meId: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveAccount, {});
  const [kind, setKind] = useState(values?.kind ?? initialKind);
  const [bank, setBank] = useState(values?.institution ?? "");
  const [owner, setOwner] = useState(values?.ownerId ?? meId);
  const [env, setEnv] = useState(
    values?.environmentId ?? environments[0]?.id ?? "",
  );
  const editing = !!values;
  const credit = kind === "credit";
  const first = (n: string) => n.trim().split(/\s+/)[0] || n;

  return (
    <form action={action} className="mt-5 space-y-5">
      {editing && <input type="hidden" name="id" value={values.id} />}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="institution" value={bank} />
      <input type="hidden" name="owner_id" value={owner} />
      <input type="hidden" name="environment_id" value={env} />

      {!editing && (
        <div
          className="grid grid-cols-2 gap-1 rounded-full bg-veil/[0.06] p-1"
          role="tablist"
          aria-label="O que cadastrar"
        >
          {(["credit", "bank"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={`rounded-full py-2.5 text-sm font-semibold transition ${kind === k ? "bg-ink text-paper" : "text-muted"}`}
            >
              {k === "credit" ? "Cartão de crédito" : "Conta"}
            </button>
          ))}
        </div>
      )}

      <div>
        <p className={labelClass}>Banco</p>
        <BankPicker value={bank} onChange={setBank} />
      </div>

      {members.length > 1 && (
        <div>
          <p className={labelClass}>
            {credit ? "De quem é o cartão" : "De quem é a conta"}
          </p>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={owner === m.id}
                onClick={() => setOwner(m.id)}
                className={`rounded-full border px-3.5 py-2 text-sm transition ${owner === m.id ? "border-ink bg-ink text-paper" : "border-line bg-field text-ink"}`}
              >
                {first(m.name)}
              </button>
            ))}
          </div>
        </div>
      )}

      {credit ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="limit" className={labelClass}>
                Limite total
              </label>
              <input
                id="limit"
                name="limit"
                inputMode="decimal"
                required
                placeholder="0,00"
                defaultValue={
                  values?.limitCents ? centsToInput(values.limitCents) : ""
                }
                className={`${inputClass} money`}
              />
            </div>
            <div>
              <label htmlFor="free" className={labelClass}>
                Limite livre{" "}
                <span className="font-normal text-muted">(opcional)</span>
              </label>
              <input
                id="free"
                name="free"
                inputMode="decimal"
                placeholder="0,00"
                defaultValue={
                  values?.freeCents != null
                    ? centsToInput(values.freeCents)
                    : ""
                }
                className={`${inputClass} money`}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="close_day" className={labelClass}>
                Fecha no dia
              </label>
              <input
                id="close_day"
                name="close_day"
                inputMode="numeric"
                required
                placeholder="10"
                maxLength={2}
                defaultValue={values?.closeDay ?? ""}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="due_day" className={labelClass}>
                Vence no dia
              </label>
              <input
                id="due_day"
                name="due_day"
                inputMode="numeric"
                required
                placeholder="17"
                maxLength={2}
                defaultValue={values?.dueDay ?? ""}
                className={inputClass}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted">
            Os dois dias aparecem no app do banco, na fatura. Com eles o app
            avisa quando fechar e mostra o melhor cartão para comprar.
          </p>
          {environments.length > 1 && (
            <div>
              <p className={labelClass}>A fatura entra em</p>
              <div className="flex flex-wrap gap-2">
                {environments.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={env === e.id}
                    onClick={() => setEnv(e.id)}
                    className={`rounded-full border px-3.5 py-2 text-sm transition ${env === e.id ? "border-ink bg-ink text-paper" : "border-line bg-field text-ink"}`}
                  >
                    {e.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div>
          <label htmlFor="balance" className={labelClass}>
            Saldo agora
          </label>
          <input
            id="balance"
            name="balance"
            inputMode="decimal"
            required
            placeholder="0,00"
            defaultValue={
              values?.balanceCents != null
                ? centsToInput(values.balanceCents)
                : ""
            }
            className={`${inputClass} money`}
          />
          <p className="mt-1.5 text-xs text-muted">
            O valor que aparece no app do banco. Atualize quando quiser.
          </p>
        </div>
      )}

      <FormMessage key={state.at} error={state.error} />
      <SubmitButton
        className="w-full py-3.5 text-[15px]"
        disabled={!bank.trim()}
      >
        {editing ? "Salvar" : credit ? "Adicionar cartão" : "Adicionar conta"}
      </SubmitButton>
    </form>
  );
}
