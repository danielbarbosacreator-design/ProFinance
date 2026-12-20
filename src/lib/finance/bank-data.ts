import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BankAccount, BankTx } from "./banks";

// Leituras das contas e compras vindas do banco. O RLS limita tudo ao espaço da pessoa.

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const ACC_COLS =
  "id, owner_id, institution, kind, name, number, balance_cents, credit_limit_cents, available_limit_cents, bill_cents, bill_due_date, data_at, brand_color, card_brand, close_day, updated_at";
const TX_COLS =
  "id, account_id, owner_id, occurred_on, description, amount_cents, direction";

function toAccount(r: Row): BankAccount {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    institution: String(r.institution),
    kind: r.kind === "credit" ? "credit" : "bank",
    name: String(r.name),
    number: (r.number as string | null) ?? null,
    balanceCents: num(r.balance_cents),
    creditLimitCents: num(r.credit_limit_cents),
    availableLimitCents: num(r.available_limit_cents),
    billCents: num(r.bill_cents),
    billDueDate: (r.bill_due_date as string | null) ?? null,
    dataAt: (r.data_at as string | null) ?? null,
    brandColor: (r.brand_color as string | null) ?? null,
    cardBrand: (r.card_brand as string | null) ?? null,
    closeDay: num(r.close_day),
    updatedAt: String(r.updated_at),
  };
}

function toTx(r: Row): BankTx {
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    ownerId: String(r.owner_id),
    occurredOn: String(r.occurred_on),
    description: String(r.description),
    amountCents: Number(r.amount_cents),
    direction: r.direction === "in" ? "in" : "out",
  };
}

export async function getBankAccounts(): Promise<BankAccount[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("bank_accounts")
    .select(ACC_COLS)
    .order("institution")
    .order("name");
  return ((data ?? []) as Row[]).map(toAccount);
}

export async function getBankAccount(id: string): Promise<BankAccount | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("bank_accounts")
    .select(ACC_COLS)
    .eq("id", id)
    .maybeSingle();
  return data ? toAccount(data as Row) : null;
}

/** Movimentações desde uma data (todas as direções), opcionalmente de uma pessoa ou de algumas contas. */
export async function getBankTxs(opts: {
  since: string;
  ownerId?: string | null;
  accountIds?: string[];
}): Promise<BankTx[]> {
  const supabase = await createClient();
  let q = supabase
    .from("bank_transactions")
    .select(TX_COLS)
    .gte("occurred_on", opts.since)
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(3000);
  if (opts.ownerId) q = q.eq("owner_id", opts.ownerId);
  if (opts.accountIds)
    q = q.in(
      "account_id",
      opts.accountIds.length
        ? opts.accountIds
        : ["00000000-0000-0000-0000-000000000000"],
    );
  const { data } = await q;
  return ((data ?? []) as Row[]).map(toTx);
}

export type LinkStatus = {
  connected: boolean;
  last_sync_at: string | null;
  last_error: string | null;
} | null;

export async function getLinkStatus(): Promise<LinkStatus> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("pluggy_link_status");
  return ((data ?? []) as NonNullable<LinkStatus>[])[0] ?? null;
}
