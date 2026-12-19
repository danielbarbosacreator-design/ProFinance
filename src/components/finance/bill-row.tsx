"use client";

import Link from "next/link";
import { useState } from "react";
import type { Bill } from "@/lib/finance/calc";
import { isOpen, remainingCents } from "@/lib/finance/calc";
import { formatBRL } from "@/lib/money";
import { shortDate } from "@/lib/dates";
import { StatusBadge } from "./bits";
import { PayButton, PayPanel } from "./pay-form";

export function BillRow({ bill, today, envName }: { bill: Bill; today: string; envName?: string }) {
  const [paying, setPaying] = useState(false);
  const rest = remainingCents(bill);
  const open = isOpen(bill);
  const partial = open && bill.paidCents > 0;
  const receivable = bill.direction === "receivable";

  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/contas/${bill.id}`} className="font-medium hover:text-brand">
            {receivable && <span className="mr-1 text-brand">↓</span>}
            {bill.description}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <StatusBadge bill={bill} today={today} />
            <span>{bill.dueDate ? `vence ${shortDate(bill.dueDate)}` : "sem data"}</span>
            {bill.installmentNumber && bill.installmentTotal && (
              <span>
                parcela {bill.installmentNumber}/{bill.installmentTotal}
              </span>
            )}
            {envName && <span className="text-muted/80">{envName}</span>}
            {bill.category && <span className="text-muted/80">{bill.category}</span>}
          </div>
          {bill.notes && <p className="mt-1 text-xs italic text-muted">“{bill.notes}”</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
          <p className={`money font-semibold ${bill.amountCents === null ? "text-muted" : receivable ? "text-brand" : ""}`}>
            {bill.amountCents === null ? "A informar" : formatBRL(bill.amountCents)}
          </p>
          {partial && rest !== null && <p className="money text-xs text-coral">falta {formatBRL(rest)}</p>}
          {open && <PayButton open={paying} onClick={() => setPaying((v) => !v)} receivable={receivable} />}
        </div>
      </div>
      {paying && <PayPanel billId={bill.id} remainingCents={rest} receivable={receivable} today={today} onClose={() => setPaying(false)} />}
    </li>
  );
}
