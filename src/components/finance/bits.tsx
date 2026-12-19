import Link from "next/link";
import type { ReactNode } from "react";
import type { Bill, Environment } from "@/lib/finance/calc";
import { isOverdue } from "@/lib/finance/calc";
import { formatBRL } from "@/lib/money";
import { monthLabel } from "@/lib/dates";

export type Params = Record<string, string | null | undefined>;

export function hrefWith(path: string, current: Params, change: Params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...change })) if (v) sp.set(k, v);
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

/** Mês anterior / próximo + abas de ambiente. */
export function FilterBar({
  path,
  params,
  month,
  envId,
  environments,
  showEnvs = true,
  children,
}: {
  path: string;
  params: Params;
  month: string;
  envId: string | null;
  environments: Environment[];
  showEnvs?: boolean;
  children?: ReactNode;
}) {
  const [y] = month.split("-");
  const chip = (active: boolean) =>
    `shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
      active ? "border-ink bg-ink text-white" : "border-line bg-white text-muted hover:text-ink"
    }`;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Link href={hrefWith(path, params, { mes: shiftMonth(month, -1) })} className="rounded-lg px-2 py-1 text-xl text-muted hover:bg-white" aria-label="Mês anterior">
            ‹
          </Link>
          <h1 className="min-w-36 text-center text-xl font-semibold capitalize tracking-tight">
            {monthLabel(month)} <span className="text-muted">{y}</span>
          </h1>
          <Link href={hrefWith(path, params, { mes: shiftMonth(month, 1) })} className="rounded-lg px-2 py-1 text-xl text-muted hover:bg-white" aria-label="Próximo mês">
            ›
          </Link>
        </div>
        {children}
      </div>
      {showEnvs && environments.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <Link href={hrefWith(path, params, { amb: null })} className={chip(envId === null)}>
            Consolidado
          </Link>
          {environments.map((e) => (
            <Link key={e.id} href={hrefWith(path, params, { amb: e.id })} className={chip(envId === e.id)}>
              {e.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function Kpi({
  label,
  value,
  hint,
  tone,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "good" | "bad" | "muted";
  children?: ReactNode;
}) {
  const color = tone === "good" ? "text-brand" : tone === "bad" ? "text-coral" : tone === "muted" ? "text-muted" : "text-ink";
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`money mt-1 text-xl font-semibold tracking-tight ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs leading-snug text-muted">{hint}</p>}
      {children}
    </div>
  );
}

export function Money({ cents }: { cents: number | null }) {
  return <span className="money">{cents === null ? "A informar" : formatBRL(cents)}</span>;
}

export function unknownHint(n: number) {
  return n > 0 ? `+ ${n} ${n === 1 ? "conta" : "contas"} sem valor informado` : undefined;
}

const STATUS: Record<Bill["status"], { label: string; cls: string }> = {
  open: { label: "Pendente", cls: "bg-paper text-ink" },
  paid: { label: "Pago", cls: "bg-brand-soft text-brand-ink" },
  renegotiating: { label: "Renegociar", cls: "bg-amber-100 text-amber-900" },
  canceled: { label: "Cancelada", cls: "bg-paper text-muted line-through" },
};

export function StatusBadge({ bill, today }: { bill: Bill; today: string }) {
  if (isOverdue(bill, today) && bill.status === "open") {
    return <span className="rounded-md bg-coral-soft px-1.5 py-0.5 text-[11px] font-semibold text-coral">● Vencida</span>;
  }
  const s = STATUS[bill.status];
  const received = bill.direction === "receivable" && bill.status === "paid";
  return (
    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${s.cls}`}>
      {received ? "Recebido" : bill.direction === "receivable" && bill.status === "open" ? "Previsto" : s.label}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-5 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}
