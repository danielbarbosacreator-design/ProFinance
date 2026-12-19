"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { payBill, type ActionState } from "@/app/(app)/contas/actions";
import { FormMessage, SubmitButton, inputClass } from "@/components/ui";

function centsToInput(c: number | null) {
  return c === null ? "" : (c / 100).toFixed(2).replace(".", ",");
}

type PayProps = { billId: string; remainingCents: number | null; receivable: boolean; today: string };

/** Formulário de pagamento (valor + data). Valor menor que o total = pagamento parcial. */
export function PayPanel({ billId, remainingCents, receivable, today, onClose }: PayProps & { onClose: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(payBill, {});
  // Depois de registrar, mostra o ✓ por um instante e fecha sozinho.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!state.savedAt) return;
    const t = window.setTimeout(() => closeRef.current(), 1400);
    return () => window.clearTimeout(t);
  }, [state.savedAt]);
  if (state.savedAt) {
    return <p className="rise mt-2 rounded-lg bg-paid-soft px-3 py-2 text-sm font-medium text-paid-ink">✓ {receivable ? "Recebimento" : "Pagamento"} registrado</p>;
  }
  return (
    <form action={action} className="mt-2 w-full space-y-2 rounded-xl border border-line bg-field p-3">
      <input type="hidden" name="bill_id" value={billId} />
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">
          Valor {receivable ? "recebido" : "pago"}
          <input name="amount" inputMode="decimal" required autoFocus defaultValue={centsToInput(remainingCents)} placeholder="0,00" className={`${inputClass} money mt-1 py-2`} />
        </label>
        <label className="text-xs text-muted">
          Data
          <input name="paid_on" type="date" required defaultValue={today} className={`${inputClass} mt-1 py-2`} />
        </label>
      </div>
      <p className="text-[11px] text-muted">Valor menor que o total = pagamento parcial; a conta continua em aberto.</p>
      <FormMessage error={state.error} />
      <div className="flex gap-2">
        <SubmitButton className="flex-1 py-2" pendingText="Salvando…">
          Confirmar
        </SubmitButton>
        <button type="button" onClick={onClose} className="rounded-xl px-3 text-sm text-muted">
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function PayButton({ open, onClick, receivable }: { open: boolean; onClick: () => void; receivable: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${open ? "border-brand text-brand" : "border-line bg-field text-ink hover:border-brand hover:text-brand"}`}
    >
      {receivable ? "Receber" : "Pagar"}
    </button>
  );
}

/** Botão + painel juntos (usado na tela da conta). */
export function PayForm(props: PayProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-end">
      <PayButton open={open} onClick={() => setOpen((v) => !v)} receivable={props.receivable} />
      {open && <PayPanel {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}
