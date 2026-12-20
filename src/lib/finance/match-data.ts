import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getBankAccounts, getBankTxs } from "./bank-data";
import { addDays } from "./banks";
import {
  matchPayments,
  type MatchBill,
  type MatchTx,
  type Suggestion,
} from "./matches";

/** Sugestões "pagamento visto no banco" para as contas em aberto do mês atual e do anterior. */
export async function getPaymentSuggestions(
  today: string,
  memberNames: string[],
): Promise<Suggestion[]> {
  const accounts = await getBankAccounts();
  if (!accounts.length) return [];
  const [y, m] = today.split("-").map(Number);
  const prevMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
  const thisMonth = `${today.slice(0, 7)}-01`;

  const supabase = await createClient();
  const [billsRes, txs, usedRes, dismissedRes] = await Promise.all([
    supabase
      .from("bills")
      .select(
        "id, direction, description, amount_cents, due_date, reference_month",
      )
      .eq("status", "open")
      .gte("reference_month", prevMonth)
      .lte("reference_month", thisMonth),
    getBankTxs({ since: addDays(today, -62) }),
    supabase
      .from("bill_payments")
      .select("bank_tx_id")
      .not("bank_tx_id", "is", null),
    supabase.from("bank_match_dismissals").select("bill_id, bank_tx_id"),
  ]);

  const byId = new Map(accounts.map((a) => [a.id, a]));
  const bills: MatchBill[] = (billsRes.data ?? []).map((b) => ({
    id: b.id,
    direction: b.direction === "receivable" ? "receivable" : "payable",
    description: b.description,
    amountCents: b.amount_cents === null ? null : Number(b.amount_cents),
    dueDate: b.due_date,
    referenceMonth: b.reference_month,
  }));
  const mtxs: MatchTx[] = txs.flatMap((t) => {
    const a = byId.get(t.accountId);
    return a ? [{ ...t, accountKind: a.kind, institution: a.institution }] : [];
  });

  return matchPayments({
    bills,
    txs: mtxs,
    usedTxIds: new Set((usedRes.data ?? []).map((r) => String(r.bank_tx_id))),
    dismissed: new Set(
      (dismissedRes.data ?? []).map((r) => `${r.bill_id}|${r.bank_tx_id}`),
    ),
    memberNames,
  });
}
