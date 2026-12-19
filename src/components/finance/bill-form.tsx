"use client";

import { useActionState, useRef, useState } from "react";
import { saveBill, type ActionState } from "@/app/(app)/contas/actions";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import type { Bill, Environment } from "@/lib/finance/calc";

type Cat = { id: string; name: string };
type Source = { name: string; environmentId: string };

/**
 * Formulário único para os dois tipos de lançamento:
 * - Entrada: dinheiro que entra (Pro Creator, Marketeria, um cliente pagando…)
 * - Conta a pagar: dinheiro que sai.
 */
export function BillForm({
  householdId,
  environments,
  expenseCategories,
  incomeCategories,
  bill,
  defaultEnvId,
  defaultMonth,
  defaultDirection = "payable",
  incomeSources = [],
  heading = false,
}: {
  householdId: string;
  environments: Environment[];
  expenseCategories: Cat[];
  incomeCategories: Cat[];
  bill?: Bill;
  defaultEnvId?: string | null;
  defaultMonth: string; // AAAA-MM
  defaultDirection?: Bill["direction"];
  incomeSources?: Source[];
  heading?: boolean;
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveBill, {});
  const [direction, setDirection] = useState<Bill["direction"]>(bill?.direction ?? defaultDirection);
  const [description, setDescription] = useState(bill?.description ?? "");
  const [envId, setEnvId] = useState(bill?.environmentId ?? defaultEnvId ?? environments[0]?.id ?? "");
  const [dueDate, setDueDate] = useState(bill?.dueDate ?? "");
  const [month, setMonth] = useState(bill?.referenceMonth.slice(0, 7) ?? defaultMonth);
  const [monthTouched, setMonthTouched] = useState(Boolean(bill));
  const [status, setStatus] = useState(bill?.status ?? "open");
  const descRef = useRef<HTMLInputElement>(null);

  const isEntry = direction === "receivable";
  const cats = isEntry ? incomeCategories : expenseCategories;
  const amount = bill?.amountCents != null ? (bill.amountCents / 100).toFixed(2).replace(".", ",") : "";
  const otherEnv = environments.find((e) => e.kind === "other") ?? environments.find((e) => e.kind === "personal") ?? environments[0];

  function pickSource(s: Source | null) {
    if (s) {
      setDescription(s.name);
      setEnvId(s.environmentId);
    } else {
      setDescription("");
      if (otherEnv) setEnvId(otherEnv.id);
      descRef.current?.focus();
    }
  }

  function changeDate(v: string) {
    setDueDate(v);
    if (!monthTouched && /^\d{4}-\d{2}/.test(v)) setMonth(v.slice(0, 7));
  }

  const statusOptions: { value: Bill["status"]; label: string }[] = isEntry
    ? [
        { value: "open", label: "Vai entrar" },
        { value: "paid", label: "Já recebi" },
        ...(bill?.status === "canceled" ? [{ value: "canceled" as const, label: "Cancelada" }] : []),
      ]
    : [];

  return (
    <form action={action} className="space-y-5">
      {bill && <input type="hidden" name="id" value={bill.id} />}
      <input type="hidden" name="household_id" value={householdId} />

      {heading && <h1 className="text-xl font-semibold tracking-tight">{isEntry ? "Nova entrada" : "Nova conta a pagar"}</h1>}

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
        {(["receivable", "payable"] as const).map((d) => (
          <label
            key={d}
            className={`cursor-pointer rounded-lg py-2.5 text-center text-sm font-semibold transition ${
              direction === d ? (d === "receivable" ? "bg-brand text-on-brand" : "bg-coral text-paper") : "text-muted"
            }`}
          >
            <input
              type="radio"
              name="direction"
              value={d}
              checked={direction === d}
              onChange={() => {
                setDirection(d);
                if (status === "renegotiating" && d === "receivable") setStatus("open");
              }}
              className="sr-only"
            />
            {d === "receivable" ? "↓ Entrada" : "↑ Conta a pagar"}
          </label>
        ))}
      </div>

      <div>
        <label htmlFor="description" className={labelClass}>
          {isEntry ? "De onde vem?" : "Descrição"}
        </label>
        {isEntry && incomeSources.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-2">
            {incomeSources.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => pickSource(s)}
                className={`rounded-full border px-3 py-1.5 text-sm transition ${
                  description.trim().toLowerCase() === s.name.toLowerCase()
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line bg-field text-ink hover:border-muted"
                }`}
              >
                {s.name}
              </button>
            ))}
            <button type="button" onClick={() => pickSource(null)} className="rounded-full border border-dashed border-line px-3 py-1.5 text-sm text-muted hover:text-ink">
              + Outro cliente
            </button>
          </div>
        )}
        <input
          ref={descRef}
          id="description"
          name="description"
          required
          maxLength={120}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={isEntry ? "Pro Creator, Marketeria, nome do cliente…" : "Ex.: Unimed, cartão Nubank, aluguel…"}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="amount" className={labelClass}>
          Valor <span className="font-normal text-muted">(vazio = a informar)</span>
        </label>
        <input id="amount" name="amount" inputMode="decimal" defaultValue={amount} placeholder="R$ 0,00" className={`${inputClass} money text-lg`} />
      </div>

      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
        <div>
          <label htmlFor="due_date" className={labelClass}>
            {isEntry ? "Data que entra" : "Vencimento"} <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input id="due_date" name="due_date" type="date" value={dueDate} onChange={(e) => changeDate(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="reference_month" className={labelClass}>
            Mês
          </label>
          <input
            id="reference_month"
            name="reference_month"
            type="month"
            required
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setMonthTouched(true);
            }}
            className={inputClass}
          />
        </div>
      </div>

      {isEntry ? (
        <div>
          <p className={labelClass}>Situação</p>
          <input type="hidden" name="status" value={status} />
          <div className={`grid gap-1 rounded-xl bg-paper p-1 ${statusOptions.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
            {statusOptions.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => setStatus(o.value)}
                className={`rounded-lg py-2.5 text-sm font-semibold transition ${status === o.value ? "bg-field text-ink" : "text-muted"}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <input type="hidden" name="category_id" value={bill?.categoryId ?? ""} />
        </div>
      ) : (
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
            <select id="status" name="status" value={status} onChange={(e) => setStatus(e.target.value as Bill["status"])} className={inputClass}>
              <option value="open">Pendente</option>
              <option value="paid">Pago</option>
              <option value="renegotiating">Renegociar</option>
              <option value="canceled">Cancelada</option>
            </select>
          </div>
        </div>
      )}

      <div>
        <label htmlFor="environment_id" className={labelClass}>
          Ambiente
        </label>
        <select id="environment_id" name="environment_id" value={envId} onChange={(e) => setEnvId(e.target.value)} className={inputClass}>
          {environments.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </div>

      {!isEntry && (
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
      )}

      <div>
        <label htmlFor="notes" className={labelClass}>
          Observação <span className="font-normal text-muted">(opcional)</span>
        </label>
        <textarea id="notes" name="notes" rows={2} maxLength={500} defaultValue={bill?.notes ?? ""} className={inputClass} />
      </div>

      {!bill && (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-field px-3.5 py-3">
          <input type="checkbox" name="repeat" className="mt-0.5 h-4 w-4 accent-brand" />
          <span className="text-sm">
            <span className="font-medium">{isEntry ? "Entra todo mês" : "Repetir todo mês"}</span>
            <span className="block text-muted">
              {isEntry ? "Ex.: retirada mensal do Pro Creator ou um cliente fixo." : "Cria uma conta recorrente no mesmo dia."} Com valor vazio, fica como valor
              variável.
            </span>
          </span>
        </label>
      )}

      <FormMessage error={state.error} success={state.savedAt ? "Salvo!" : null} />
      <SubmitButton className="w-full">{bill ? "Salvar alterações" : isEntry ? "Salvar entrada" : "Salvar conta"}</SubmitButton>
    </form>
  );
}
