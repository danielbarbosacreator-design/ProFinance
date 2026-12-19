"use client";

import { useState, type ReactNode } from "react";

/** Abas Pendentes / Pagas da tela inicial. As listas já vêm prontas do servidor. */
export function BillTabs({
  pendingCount,
  paidCount,
  pending,
  paid,
  legend,
}: {
  pendingCount: number;
  paidCount: number;
  pending: ReactNode;
  paid: ReactNode;
  legend: ReactNode;
}) {
  const [tab, setTab] = useState<"pending" | "paid">("pending");
  const tabClass = (on: boolean) =>
    `press h-10 rounded-full text-sm transition ${on ? "bg-ink font-semibold text-paper" : "font-medium text-muted hover:text-ink"}`;
  return (
    <div>
      <div role="tablist" aria-label="Contas" className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.08] bg-white/[0.05] p-1">
        <button role="tab" aria-selected={tab === "pending"} onClick={() => setTab("pending")} className={tabClass(tab === "pending")}>
          Pendentes · {pendingCount}
        </button>
        <button role="tab" aria-selected={tab === "paid"} onClick={() => setTab("paid")} className={tabClass(tab === "paid")}>
          Pagas · {paidCount}
        </button>
      </div>
      <div className="mt-3">{legend}</div>
      <div key={tab} className="rise mt-3">
        {tab === "pending" ? pending : paid}
      </div>
    </div>
  );
}
