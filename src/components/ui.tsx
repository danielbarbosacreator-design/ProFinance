"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";

export const inputClass =
  "w-full rounded-xl border border-line bg-field px-3.5 py-3 text-base text-ink placeholder:text-muted/70 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15";

export const labelClass = "mb-1.5 block text-sm font-medium text-ink";

export function SubmitButton({
  children,
  pendingText = "Salvando…",
  variant = "primary",
  className = "",
  ...rest
}: ComponentProps<"button"> & { pendingText?: string; variant?: "primary" | "ghost" | "danger" }) {
  const { pending } = useFormStatus();
  const styles = {
    primary: "bg-brand text-on-brand hover:brightness-110 disabled:bg-brand/60",
    ghost: "border border-line bg-field text-ink hover:border-muted",
    danger: "text-coral hover:bg-coral-soft",
  }[variant];
  return (
    <button
      type="submit"
      disabled={pending || rest.disabled}
      className={`inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition ${styles} ${className}`}
      {...rest}
    >
      {pending ? pendingText : children}
    </button>
  );
}

export function FormMessage({ error, success }: { error?: string | null; success?: string | null }) {
  if (error) return <p className="rounded-lg bg-coral-soft px-3 py-2 text-sm text-coral">{error}</p>;
  if (success) return <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand">{success}</p>;
  return null;
}

export function Card({
  children,
  className = "",
  flush = false,
}: {
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-card ${flush ? "" : "p-5"} ${className}`}>{children}</section>
  );
}
