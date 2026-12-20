import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHousehold, requireUser, type Household } from "@/lib/data";
import { monthRange, todayISO } from "@/lib/dates";
import type {
  Bill,
  BusinessEntry,
  Environment,
  Payment,
  ProfitGoal,
} from "./calc";

export type FinanceContext = {
  user: { id: string; email: string };
  household: Household;
  environments: Environment[];
  envId: string | null; // null = consolidado
  month: string; // AAAA-MM-01
  today: string;
};

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Usuário, casal, ambientes e filtros (?amb=, ?mes=AAAA-MM). Gera as recorrências do mês. */
export async function loadContext(
  searchParams: Promise<SP>,
): Promise<FinanceContext> {
  const sp = await searchParams;
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");

  const today = todayISO();
  const mes = one(sp.mes);
  const month =
    mes && /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : `${today.slice(0, 7)}-01`;

  const supabase = await createClient();
  const [, environments] = await Promise.all([
    supabase.rpc("generate_recurring_bills", { p_month: month }),
    getEnvironments(),
  ]);
  const amb = one(sp.amb);
  const envId = amb && environments.some((e) => e.id === amb) ? amb : null;

  return { user, household, environments, envId, month, today };
}

export async function getEnvironments(): Promise<Environment[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("environments")
    .select("id, name, kind, opening_balance_cents, opening_balance_on")
    .eq("archived", false)
    .order("sort")
    .order("created_at");
  return (data ?? []).map((e) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    openingBalanceCents:
      e.opening_balance_cents === null ? null : Number(e.opening_balance_cents),
    openingBalanceOn: e.opening_balance_on,
  }));
}

type BillRow = {
  id: string;
  environment_id: string;
  direction: Bill["direction"];
  description: string;
  category_id: string | null;
  categories: { name: string } | null;
  amount_cents: number | null;
  reference_month: string;
  due_date: string | null;
  status: Bill["status"];
  installment_number: number | null;
  installment_total: number | null;
  notes: string | null;
  bill_payments: { amount_cents: number }[];
  recurring_rule_id: string | null;
  card_bank: string | null;
  card_owner: string | null;
};

const BILL_COLUMNS =
  "id, environment_id, direction, description, category_id, categories(name), amount_cents, reference_month, due_date, status, installment_number, installment_total, notes, recurring_rule_id, card_bank, card_owner, bill_payments(amount_cents)";

function mapBill(b: BillRow): Bill {
  return {
    id: b.id,
    environmentId: b.environment_id,
    direction: b.direction,
    description: b.description,
    category: b.categories?.name ?? null,
    categoryId: b.category_id,
    amountCents: b.amount_cents === null ? null : Number(b.amount_cents),
    referenceMonth: b.reference_month,
    dueDate: b.due_date,
    status: b.status,
    installmentNumber: b.installment_number,
    installmentTotal: b.installment_total,
    notes: b.notes,
    paidCents: (b.bill_payments ?? []).reduce(
      (s, p) => s + Number(p.amount_cents),
      0,
    ),
    recurringRuleId: b.recurring_rule_id,
    cardBank: b.card_bank,
    cardOwner: b.card_owner,
  };
}

const COMMON_BANKS = [
  "Nubank",
  "Itaú",
  "Bradesco",
  "Santander",
  "Sicredi",
  "Sicoob",
  "Inter",
  "C6",
  "Caixa",
  "Banco do Brasil",
  "Mercado Pago",
  "PicPay",
];

/** Bancos para escolher na fatura: os que já foram usados primeiro (inclui nomes antigos tipo "F01 Nubank"). */
export async function getCardBanks(): Promise<{
  used: string[];
  common: string[];
}> {
  const supabase = await createClient();
  const [{ data: marked }, { data: named }] = await Promise.all([
    supabase
      .from("bills")
      .select("card_bank")
      .not("card_bank", "is", null)
      .limit(500),
    supabase
      .from("bills")
      .select("description")
      .eq("direction", "payable")
      .ilike("description", "f%")
      .limit(500),
  ]);
  const count = new Map<string, number>();
  const add = (name: string) => {
    const known = COMMON_BANKS.find(
      (b) => b.toLowerCase() === name.toLowerCase(),
    );
    const n = known ?? name;
    count.set(n, (count.get(n) ?? 0) + 1);
  };
  for (const r of marked ?? []) if (r.card_bank) add(r.card_bank);
  for (const r of named ?? []) {
    const m = r.description.trim().match(/^f\d{1,2}\s+(\S+)/i);
    if (m) add(m[1]);
  }
  const used = [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([n]) => n)
    .slice(0, 8);
  return { used, common: COMMON_BANKS.filter((b) => !used.includes(b)) };
}

/** Contas do mês de competência (inclui as sem data daquele mês). */
export async function getBillsForMonth(
  month: string,
  envId: string | null,
): Promise<Bill[]> {
  const supabase = await createClient();
  let q = supabase
    .from("bills")
    .select(BILL_COLUMNS)
    .eq("reference_month", month);
  if (envId) q = q.eq("environment_id", envId);
  const { data, error } = await q
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("description");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as BillRow[]).map(mapBill);
}

/** Contas em aberto de qualquer mês (para projeção e vencidas). */
export async function getOpenBills(envId: string | null): Promise<Bill[]> {
  const supabase = await createClient();
  let q = supabase
    .from("bills")
    .select(BILL_COLUMNS)
    .in("status", ["open", "renegotiating"]);
  if (envId) q = q.eq("environment_id", envId);
  const { data, error } = await q.order("due_date", {
    ascending: true,
    nullsFirst: false,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as BillRow[]).map(mapBill);
}

export async function getBill(id: string): Promise<Bill | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("bills")
    .select(BILL_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  return data ? mapBill(data as unknown as BillRow) : null;
}

export async function getPayments(): Promise<Payment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bill_payments")
    .select("bill_id, amount_cents, paid_on, bills(environment_id, direction)");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => {
    const b = p.bills as unknown as {
      environment_id: string;
      direction: Payment["direction"];
    };
    return {
      billId: p.bill_id,
      environmentId: b.environment_id,
      direction: b.direction,
      amountCents: Number(p.amount_cents),
      paidOn: p.paid_on,
    };
  });
}

export async function getBusinessEntries(
  from: string,
  to: string,
  envId?: string | null,
): Promise<BusinessEntry[]> {
  const supabase = await createClient();
  let q = supabase
    .from("business_entries")
    .select(
      "id, environment_id, entry_date, type, source, is_recurring, amount_cents, notes",
    )
    .gte("entry_date", from)
    .lte("entry_date", to);
  if (envId) q = q.eq("environment_id", envId);
  const { data, error } = await q
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((e) => ({
    id: e.id,
    environmentId: e.environment_id,
    entryDate: e.entry_date,
    type: e.type,
    source: e.source,
    isRecurring: e.is_recurring,
    amountCents: Number(e.amount_cents),
    notes: e.notes,
  }));
}

export async function getAllBusinessEntriesSince(
  since: string,
): Promise<BusinessEntry[]> {
  return getBusinessEntries(since, "9999-12-31");
}

export async function getGoals(): Promise<ProfitGoal[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profit_goals")
    .select(
      "id, environment_id, starts_on, ends_on, daily_min_cents, daily_ideal_cents, objective",
    )
    .order("starts_on", { ascending: false });
  return (data ?? []).map((g) => ({
    id: g.id,
    environmentId: g.environment_id,
    startsOn: g.starts_on,
    endsOn: g.ends_on,
    dailyMinCents: Number(g.daily_min_cents),
    dailyIdealCents: Number(g.daily_ideal_cents),
    objective: g.objective,
  }));
}

/** Meta ativa hoje, ou a próxima. */
export function currentGoal(
  goals: ProfitGoal[],
  today: string,
): ProfitGoal | null {
  return (
    goals.find((g) => g.startsOn <= today && g.endsOn >= today) ??
    goals
      .filter((g) => g.startsOn > today)
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ??
    null
  );
}

export async function getCategoriesFor(kind: "expense" | "income") {
  const supabase = await createClient();
  const { data } = await supabase
    .from("categories")
    .select("id, name")
    .eq("kind", kind)
    .order("name");
  return (data ?? []) as { id: string; name: string }[];
}

export { monthRange };

export type IncomeSource = { name: string; environmentId: string };

/**
 * Origens de entrada para sugerir no formulário: as já usadas (mais recentes primeiro)
 * e os ambientes de negócio (ex.: Pro Creator). Nada inventado: tudo vem dos dados do casal.
 */
export async function getIncomeSources(
  environments: Environment[],
): Promise<IncomeSource[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("bills")
    .select("description, environment_id, created_at")
    .eq("direction", "receivable")
    .order("created_at", { ascending: false })
    .limit(200);
  const seen = new Map<string, IncomeSource>();
  for (const e of environments.filter((x) => x.kind === "business")) {
    seen.set(e.name.toLowerCase(), { name: e.name, environmentId: e.id });
  }
  for (const r of data ?? []) {
    const key = String(r.description).trim().toLowerCase();
    if (key && !seen.has(key))
      seen.set(key, {
        name: String(r.description).trim(),
        environmentId: r.environment_id as string,
      });
  }
  return [...seen.values()].slice(0, 8);
}
