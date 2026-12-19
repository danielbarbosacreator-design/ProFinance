"use client";

import { useFormStatus } from "react-dom";

/** Botão de envio que pede confirmação antes (para excluir). */
export function ConfirmSubmit({ message, children, pendingText }: { message: string; children: React.ReactNode; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
      className="press rounded-xl px-4 py-2.5 text-sm font-medium text-late-ink hover:bg-late-soft disabled:opacity-50"
    >
      {pending ? pendingText ?? "Excluindo…" : children}
    </button>
  );
}
