"use client";

import { useLinkStatus } from "next/link";

/** Pontinho pulsando dentro de um link enquanto a próxima tela carrega. */
export function LinkPending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`link-pending ${pending ? "is-pending" : ""} ${className}`} />;
}
