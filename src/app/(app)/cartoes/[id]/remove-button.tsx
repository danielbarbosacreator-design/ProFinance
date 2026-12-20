"use client";

import { useState, useTransition } from "react";
import { deleteAccount } from "../actions";

/** Remover com confirmação: a conta da fatura no Início continua (é histórico). */
export function RemoveButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="text-center">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (
            !window.confirm(
              `Remover ${label}? As contas de fatura já lançadas no Início continuam.`,
            )
          )
            return;
          start(async () => {
            const res = await deleteAccount(id);
            if (res?.error) setError(res.error);
          });
        }}
        className="rounded-xl px-4 py-3 text-sm font-semibold text-coral hover:bg-coral-soft disabled:opacity-60"
      >
        {pending ? "Removendo…" : `Remover ${label}`}
      </button>
      {error && <p className="text-sm text-coral">{error}</p>}
    </div>
  );
}
