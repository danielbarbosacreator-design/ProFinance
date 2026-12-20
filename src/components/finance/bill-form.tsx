"use client";

import { useActionState, useRef, useState } from "react";
import { saveBill, type ActionState } from "@/app/(app)/contas/actions";
import {
  FormMessage,
  SubmitButton,
  inputClass,
  labelClass,
} from "@/components/ui";
import { AmountPad } from "./amount-pad";
import { bankColor } from "@/lib/finance/bank-colors";
import { cardTheme } from "@/lib/finance/banks";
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
  cardBanks = { used: [], common: [] },
  members = [],
  meId,
  defaultKind = "conta",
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
  cardBanks?: { used: string[]; common: string[] };
  members?: { id: string; name: string }[];
  meId?: string;
  defaultKind?: "conta" | "fatura";
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveBill, {});
  const [direction, setDirection] = useState<Bill["direction"]>(
    bill?.direction ?? defaultDirection,
  );
  const [description, setDescription] = useState(bill?.description ?? "");
  // nome da fatura: automático até a pessoa digitar; em conta que já existe, mantém o nome dela
  const [nameTouched, setNameTouched] = useState(Boolean(bill?.description));
  const [envId, setEnvId] = useState(
    bill?.environmentId ?? defaultEnvId ?? environments[0]?.id ?? "",
  );
  const [dueDate, setDueDate] = useState(bill?.dueDate ?? "");
  const [month, setMonth] = useState(
    bill?.referenceMonth.slice(0, 7) ?? defaultMonth,
  );
  const [monthTouched, setMonthTouched] = useState(Boolean(bill));
  const [status, setStatus] = useState(bill?.status ?? "open");
  // entradas costumam ser mensais (clientes fixos, Pro Creator): já vem marcado
  // entradas e faturas de cartão costumam repetir todo mês: já vem marcado
  const [repeat, setRepeat] = useState(
    bill
      ? Boolean(bill.recurringRuleId)
      : defaultDirection === "receivable" ||
          (defaultDirection === "payable" && defaultKind === "fatura"),
  );
  const descRef = useRef<HTMLInputElement>(null);

  const isEntry = direction === "receivable";
  const cats = isEntry ? incomeCategories : expenseCategories;

  // fatura de cartão lançada à mão: banco + de quem; o nome sai sozinho ("Fatura Nubank · Daniel")
  const [kind, setKind] = useState<"conta" | "fatura">(
    bill ? (bill.cardBank ? "fatura" : "conta") : defaultKind,
  );
  const [bank, setBank] = useState(bill?.cardBank ?? "");
  const [otherBank, setOtherBank] = useState(
    Boolean(
      bill?.cardBank &&
      ![...cardBanks.used, ...cardBanks.common].includes(bill.cardBank),
    ),
  );
  const [owner, setOwner] = useState(bill?.cardOwner ?? meId ?? "");
  const isFatura = !isEntry && kind === "fatura";
  const firstName = (n: string) => n.trim().split(/\s+/)[0];
  const ownerName =
    members.length > 1
      ? firstName(members.find((m) => m.id === owner)?.name ?? "")
      : "";
  const faturaName = bank.trim()
    ? `Fatura ${bank.trim()}${ownerName ? ` · ${ownerName}` : ""}`
    : "";

  function chooseKind(k: "conta" | "fatura") {
    setKind(k);
    if (!bill) setRepeat(k === "fatura");
  }
  const otherEnv =
    environments.find((e) => e.kind === "other") ??
    environments.find((e) => e.kind === "personal") ??
    environments[0];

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

  return (
    <form action={action} className="space-y-5">
      {bill && <input type="hidden" name="id" value={bill.id} />}
      <input type="hidden" name="household_id" value={householdId} />

      {heading && (
        <h1 className="text-xl font-semibold tracking-tight">
          {isEntry
            ? "Nova entrada"
            : isFatura
              ? "Nova fatura de cartão"
              : "Nova conta a pagar"}
        </h1>
      )}

      <div className="grid grid-cols-2 gap-1 rounded-full border border-veil/[0.08] bg-veil/[0.05] p-1">
        {(["receivable", "payable"] as const).map((d) => (
          <label
            key={d}
            className={`press cursor-pointer rounded-full py-2.5 text-center text-sm font-semibold transition ${
              direction === d ? "bg-ink text-paper" : "text-muted"
            }`}
          >
            <input
              type="radio"
              name="direction"
              value={d}
              checked={direction === d}
              onChange={() => {
                setDirection(d);
                if (status === "renegotiating" && d === "receivable")
                  setStatus("open");
                if (!bill) setRepeat(d === "receivable" || kind === "fatura");
              }}
              className="sr-only"
            />
            {d === "receivable" ? "Entrada" : "Conta a pagar"}
          </label>
        ))}
      </div>

      {!isEntry && (
        <div
          className="grid grid-cols-2 gap-1 rounded-2xl bg-veil/[0.05] p-1"
          role="group"
          aria-label="Tipo de conta"
        >
          {(["conta", "fatura"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => chooseKind(k)}
              className={`press flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium transition ${kind === k ? "bg-veil/[0.12] text-ink" : "text-muted"}`}
            >
              {k === "fatura" && (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
                  <path d="M3 10h18M7 15h3" />
                </svg>
              )}
              {k === "conta" ? "Conta" : "Fatura de cartão"}
            </button>
          ))}
        </div>
      )}

      {isFatura ? (
        <div className="space-y-4">
          <input type="hidden" name="card_bank" value={bank.trim()} />
          <input type="hidden" name="card_owner" value={owner} />
          <div>
            <p className={labelClass}>Banco do cartão</p>
            <div className="flex flex-wrap gap-2">
              {cardBanks.used.map((b) => {
                const color = bankColor(b);
                const on = !otherBank && bank === b;
                const t = color ? cardTheme(color) : null;
                return (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setBank(b);
                      setOtherBank(false);
                    }}
                    style={
                      on && t
                        ? {
                            background: t.background,
                            color: t.ink,
                            borderColor: "transparent",
                            boxShadow: `0 6px 16px ${t.shadow}`,
                          }
                        : undefined
                    }
                    className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition ${on ? (t ? "font-semibold" : "border-ink bg-ink text-paper") : "border-line bg-field text-ink"}`}
                  >
                    {!on && color && (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-white/20"
                        style={{ background: color }}
                      />
                    )}
                    {b}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setOtherBank(true);
                  setBank("");
                }}
                className={`rounded-full border px-3.5 py-2 text-sm transition ${otherBank ? "border-ink bg-ink text-paper" : "border-dashed border-line text-muted"}`}
              >
                {cardBanks.used.length ? "Outro banco" : "Escolher banco"}
              </button>
            </div>
            {otherBank && (
              <>
                <input
                  autoFocus
                  list="bancos"
                  value={bank}
                  maxLength={40}
                  onChange={(e) => setBank(e.target.value)}
                  placeholder="Nome do banco (ex.: Itaú)"
                  aria-label="Nome do banco"
                  className={`${inputClass} mt-2.5`}
                />
                <datalist id="bancos">
                  {cardBanks.common.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </>
            )}
          </div>
          {members.length > 1 && (
            <div>
              <p className={labelClass}>De quem é o cartão</p>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setOwner(m.id)}
                    className={`rounded-full border px-3.5 py-2 text-sm transition ${owner === m.id ? "border-ink bg-ink text-paper" : "border-line bg-field text-ink"}`}
                  >
                    {firstName(m.name)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <label htmlFor="fatura_name" className={labelClass}>
              Nome
            </label>
            <input
              id="fatura_name"
              name="description"
              required
              maxLength={120}
              value={nameTouched ? description : faturaName}
              onChange={(e) => {
                setDescription(e.target.value);
                setNameTouched(true);
              }}
              placeholder="Escolha o banco ou digite o nome"
              className={inputClass}
            />
            {nameTouched && faturaName && description.trim() !== faturaName && (
              <button
                type="button"
                onClick={() => setDescription(faturaName)}
                className="mt-2 rounded-full border border-dashed border-line px-3 py-1.5 text-xs text-muted"
              >
                Usar: {faturaName}
              </button>
            )}
          </div>
        </div>
      ) : (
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
                      ? "border-ink bg-ink text-paper"
                      : "border-line bg-field text-ink hover:border-muted"
                  }`}
                >
                  {s.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => pickSource(null)}
                className="rounded-full border border-dashed border-line px-3 py-1.5 text-sm text-muted hover:text-ink"
              >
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
            placeholder={
              isEntry
                ? "Pro Creator, Marketeria, nome do cliente…"
                : "Ex.: Unimed, aluguel, escola…"
            }
            className={inputClass}
          />
        </div>
      )}

      <AmountPad
        name="amount"
        defaultCents={bill?.amountCents}
        hint={
          isEntry
            ? "entra no mês escolhido abaixo"
            : isFatura
              ? "valor da fatura (pode deixar vazio)"
              : "valor da conta"
        }
      />

      <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
        <div>
          <label htmlFor="due_date" className={labelClass}>
            {isEntry ? "Data que entra" : "Vencimento"}{" "}
            <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input
            id="due_date"
            name="due_date"
            type="date"
            value={dueDate}
            onChange={(e) => changeDate(e.target.value)}
            className={inputClass}
          />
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
        <>
          <input
            type="hidden"
            name="status"
            value={status === "renegotiating" ? "open" : status}
          />
          <input
            type="hidden"
            name="category_id"
            value={bill?.categoryId ?? ""}
          />
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          <div>
            <label htmlFor="category_id" className={labelClass}>
              Categoria
            </label>
            <select
              id="category_id"
              name="category_id"
              defaultValue={bill?.categoryId ?? ""}
              className={inputClass}
            >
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
            <select
              id="status"
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as Bill["status"])}
              className={inputClass}
            >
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
        <select
          id="environment_id"
          name="environment_id"
          value={envId}
          onChange={(e) => setEnvId(e.target.value)}
          className={inputClass}
        >
          {environments.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </div>

      {!isEntry && !isFatura && (
        <fieldset>
          <legend className={labelClass}>
            Parcelamento{" "}
            <span className="font-normal text-muted">(opcional)</span>
          </legend>
          <div className="flex items-center gap-2">
            <input
              name="installment_number"
              type="number"
              min={1}
              defaultValue={bill?.installmentNumber ?? ""}
              placeholder="Parcela"
              className={`${inputClass} w-28`}
            />
            <span className="text-muted">de</span>
            <input
              name="installment_total"
              type="number"
              min={1}
              defaultValue={bill?.installmentTotal ?? ""}
              placeholder="Total"
              className={`${inputClass} w-28`}
            />
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor="notes" className={labelClass}>
          Observação <span className="font-normal text-muted">(opcional)</span>
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={2}
          maxLength={500}
          defaultValue={bill?.notes ?? ""}
          className={inputClass}
        />
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-line bg-field px-3.5 py-3">
        {bill && <input type="hidden" name="repeat_present" value="1" />}
        <input
          type="checkbox"
          name="repeat"
          checked={repeat}
          onChange={(e) => setRepeat(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-brand"
        />
        <span className="text-sm">
          <span className="font-medium">
            {isEntry
              ? "Entra todo mês"
              : isFatura
                ? "Fatura todo mês"
                : "Repetir todo mês"}
          </span>
          <span className="block text-muted">
            {isEntry
              ? "Cliente fixo ou retirada mensal: aparece sozinha nos próximos meses. Com valor vazio, fica como valor variável."
              : isFatura
                ? "A fatura do próximo mês aparece sozinha, no mesmo dia e sem valor, para você preencher."
                : "Cria a mesma conta nos próximos meses. Com valor vazio, fica como valor variável."}
          </span>
        </span>
      </label>

      <FormMessage
        error={state.error}
        success={state.savedAt ? "Salvo!" : null}
      />
      <SubmitButton className="w-full">
        {bill
          ? "Salvar alterações"
          : isEntry
            ? "Salvar entrada"
            : isFatura
              ? "Salvar fatura"
              : "Salvar conta"}
      </SubmitButton>
    </form>
  );
}
