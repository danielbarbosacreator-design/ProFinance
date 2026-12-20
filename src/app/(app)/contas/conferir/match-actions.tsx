"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast";
import { confirmBankPayment, dismissBankMatch } from "../actions";

export function MatchActions({ billId, txId, label, isIn }: { billId: string; txId: string; label: string; isIn: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 flex gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await confirmBankPayment(billId, txId);
            toast.show(r.error ? { message: r.error, tone: "error" } : { message: label });
          })
        }
        className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-[14px] bg-ink text-sm font-semibold text-paper disabled:opacity-60"
      >
        {pending && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-paper/30 border-t-paper" aria-hidden="true" />}
        {isIn ? "Marcar como recebida" : "Marcar como paga"}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await dismissBankMatch(billId, txId);
            if (r.error) toast.show({ message: r.error, tone: "error" });
          })
        }
        className="press h-11 rounded-[14px] border border-veil/10 px-4 text-sm font-medium text-soft disabled:opacity-60"
      >
        Não é essa
      </button>
    </div>
  );
}
