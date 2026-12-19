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
  const tabClass = (on: boolean) => `press relative z-10 h-10 rounded-full text-sm transition-colors duration-200 ${on ? "font-semibold text-paper" : "font-medium text-muted hover:text-ink"}`;
  return (
    <div>
      <div role="tablist" aria-label="Contas" className="relative grid grid-cols-2 gap-1 rounded-full border border-veil/[0.08] bg-veil/[0.05] p-1">
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 w-[calc(50%-6px)] rounded-full bg-ink shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
          style={{ transform: tab === "paid" ? "translateX(calc(100% + 4px))" : "none" }}
        />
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
