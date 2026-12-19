"use client";

import { useActionState, useState } from "react";
import { saveBill, type ActionState } from "@/app/(app)/contas/actions";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import type { Bill, Environment } from "@/lib/finance/calc";

type Cat = { id: string; name: string };

export function BillForm({
  householdId,
  environments,
  expenseCategories,
  incomeCategories,
  bill,
  defaultEnvId,
  defaultMonth,
  defaultDirection = "payable",
}: {
  householdId: string;
  environments: Environment[];
  expenseCategories: Cat[];
  incomeCategories: Cat[];
  bill?: Bill;
  defaultEnvId?: string | null;
  defaultMonth: string; // AAAA-MM
  defaultDirection?: Bill["direction"];
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveBill, {});
  const [direction, setDirection] = useState<Bill["direction"]>(bill?.direction ?? defaultDirection);
  const cats = direction === "payable" ? expenseCategories : incomeCategories;
  const amount = bill?.amountCents != null ? (bill.amountCents / 100).toFixed(2).replace(".", ",") : "";

  return (
    <form action={action} className="space-y-4">
      {bill && <input type="hidden" name="id" value={bill.id} />}
      <input type="hidden" name="household_id" value={householdId} />

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
        {(["payable", "receivable"] as const).map((d) => (
          <label key={d} className={`cursor-pointer rounded-lg py-2 text-center text-sm font-semibold ${direction === d ? "bg-field shadow-sm" : "text-muted"}`}>
            <input type="radio" name="direction" value={d} checked={direction === d} onChange={() => setDirection(d)} className="sr-only" />
            {d === "payable" ? "A pagar" : "A receber"}
          </label>
        ))}
      </div>

      <div>
        <label htmlFor="description" className={labelClass}>
          Descrição
        </label>
        <input id="description" name="description" required maxLength={120} defaultValue={bill?.description} className={inputClass} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="amount" className={labelClass}>
            Valor <span className="font-normal text-muted">(vazio = a informar)</span>
          </label>
          <input id="amount" name="amount" inputMode="decimal" defaultValue={amount} placeholder="A informar" className={`${inputClass} money`} />
        </div>
        <div>
          <label htmlFor="environment_id" className={labelClass}>
            Ambiente
          </label>
          <select id="environment_id" name="environment_id" defaultValue={bill?.environmentId ?? defaultEnvId ?? environments[0]?.id} className={inputClass}>
            {environments.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
        <div>
          <label htmlFor="due_date" className={labelClass}>
            Vencimento <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input id="due_date" name="due_date" type="date" defaultValue={bill?.dueDate ?? ""} className={inputClass} />
        </div>
        <div>
          <label htmlFor="reference_month" className={labelClass}>
            Mês da conta
          </label>
          <input
            id="reference_month"
            name="reference_month"
            type="month"
            required
            defaultValue={bill?.referenceMonth.slice(0, 7) ?? defaultMonth}
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
        <div>
          <label htmlFor="category_id" className={labelClass}>
            Categoria
          </label>
          <select id="category_id" name="category_id" defaultValue={bill?.categoryId ?? ""} className={inputClass}>
            <option value="">Sem categoria</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="status" className={labelClass}>
            Situação
          </label>
          <select id="status" name="status" defaultValue={bill?.status ?? "open"} className={inputClass}>
            <option value="open">{direction === "payable" ? "Pendente" : "Previsto"}</option>
            <option value="paid">{direction === "payable" ? "Pago" : "Recebido"}</option>
            <option value="renegotiating">Renegociar</option>
            <option value="canceled">Cancelada</option>
          </select>
        </div>
      </div>

      <fieldset>
        <legend className={labelClass}>
          Parcelamento <span className="font-normal text-muted">(opcional)</span>
        </legend>
        <div className="flex items-center gap-2">
          <input name="installment_number" type="number" min={1} defaultValue={bill?.installmentNumber ?? ""} placeholder="Parcela" className={`${inputClass} w-28`} />
          <span className="text-muted">de</span>
          <input name="installment_total" type="number" min={1} defaultValue={bill?.installmentTotal ?? ""} placeholder="Total" className={`${inputClass} w-28`} />
        </div>
      </fieldset>

      <div>
        <label htmlFor="notes" className={labelClass}>
          Observação
        </label>
        <textarea id="notes" name="notes" rows={2} maxLength={500} defaultValue={bill?.notes ?? ""} className={inputClass} />
      </div>

      {!bill && (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-field px-3.5 py-3">
          <input type="checkbox" name="repeat" className="mt-0.5 h-4 w-4 accent-brand" />
          <span className="text-sm">
            <span className="font-medium">Repetir todo mês</span>
            <span className="block text-muted">Cria uma conta recorrente no mesmo dia. Com valor vazio, fica como valor variável.</span>
          </span>
        </label>
      )}

      <FormMessage error={state.error} success={state.savedAt ? "Salvo!" : null} />
      <SubmitButton className="w-full">{bill ? "Salvar alterações" : "Cadastrar"}</SubmitButton>
    </form>
  );
}
