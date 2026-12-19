"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import type { Category, Member, SplitMode } from "@/lib/data";
import { addTransaction, type AddState } from "./actions";

type Props = {
  me: string;
  members: Member[];
  categories: Category[];
  today: string;
  defaultSplit: SplitMode;
};

const SPLIT_LABELS: { value: SplitMode; label: string }[] = [
  { value: "equal", label: "Meio a meio" },
  { value: "proportional", label: "Proporcional à renda" },
  { value: "individual", label: "Não dividir (só de quem pagou)" },
];

export function AddTransactionForm({ me, members, categories, today, defaultSplit }: Props) {
  const [state, action] = useActionState<AddState, FormData>(addTransaction, {});
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [paidBy, setPaidBy] = useState(me);
  const [isPrivate, setIsPrivate] = useState(false);
  const isCouple = members.length >= 2;
  const canBePrivate = kind === "expense" && paidBy === me;

  return (
    // key: limpa o formulário depois de salvar
    <form key={state.savedAt ?? 0} action={action} className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
        {(["expense", "income"] as const).map((k) => (
          <label
            key={k}
            className={`cursor-pointer rounded-lg py-2 text-center text-sm font-semibold transition ${
              kind === k ? "bg-white text-ink shadow-sm" : "text-muted"
            }`}
          >
            <input
              type="radio"
              name="kind"
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
              className="sr-only"
            />
            {k === "expense" ? "Gasto" : "Receita"}
          </label>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_1.4fr] gap-3">
        <div>
          <label htmlFor="amount" className={labelClass}>
            Valor
          </label>
          <input id="amount" name="amount" inputMode="decimal" required placeholder="0,00" className={`${inputClass} money`} />
        </div>
        <div>
          <label htmlFor="description" className={labelClass}>
            Descrição
          </label>
          <input
            id="description"
            name="description"
            required
            maxLength={120}
            placeholder={kind === "expense" ? "Mercado" : "Salário"}
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="category_id" className={labelClass}>
            Categoria
          </label>
          <select id="category_id" name="category_id" className={inputClass} defaultValue="">
            <option value="">Sem categoria</option>
            {categories
              .filter((c) => c.kind === kind)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label htmlFor="occurred_on" className={labelClass}>
            Data
          </label>
          <input id="occurred_on" name="occurred_on" type="date" required defaultValue={today} className={inputClass} />
        </div>
      </div>

      {kind === "expense" && isCouple && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="paid_by" className={labelClass}>
              Quem pagou
            </label>
            <select
              id="paid_by"
              name="paid_by"
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              className={inputClass}
            >
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.userId === me ? "Eu" : m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="split_mode" className={labelClass}>
              Divisão
            </label>
            <select
              id="split_mode"
              name="split_mode"
              defaultValue={defaultSplit}
              disabled={isPrivate && canBePrivate}
              className={inputClass}
            >
              {SPLIT_LABELS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {canBePrivate && (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
          <input
            type="checkbox"
            name="private"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-brand"
          />
          <span className="text-sm">
            <span className="font-medium">Privado</span>
            <span className="block text-muted">Só você vê. Não entra na divisão do casal.</span>
          </span>
        </label>
      )}

      <FormMessage error={state.error} success={state.savedAt ? "Lançado!" : null} />
      <SubmitButton className="w-full">{kind === "expense" ? "Lançar gasto" : "Lançar receita"}</SubmitButton>
    </form>
  );
}
