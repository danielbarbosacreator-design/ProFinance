import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";

export type SplitMode = "equal" | "proportional" | "custom" | "individual";

export type Member = {
  userId: string;
  role: "owner" | "partner";
  name: string;
  avatarUrl: string | null;
};

/** URL pública da foto (bucket "avatars"); o caminho já foi validado no banco. */
export function avatarUrl(path: string | null | undefined): string | null {
  return path ? `${supabaseEnv().url}/storage/v1/object/public/avatars/${path}` : null;
}

export type Household = {
  id: string;
  name: string;
  defaultSplit: SplitMode;
  members: Member[];
};

export type Transaction = {
  id: string;
  kind: "expense" | "income";
  amountCents: number;
  description: string;
  occurredOn: string;
  paidBy: string;
  createdBy: string;
  visibility: "shared" | "private";
  splitMode: SplitMode;
  category: string | null;
  splits: { userId: string; shareCents: number }[];
};

export type Category = { id: string; name: string; kind: "expense" | "income" };

export type Balance = { userId: string; netCents: number };

/** Usuário logado (validado pelo Supabase). Redireciona para /entrar se não houver sessão. */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/entrar");
  return { id: claims.sub as string, email: (claims.email as string | undefined) ?? "" };
}

export async function getHousehold(userId: string): Promise<Household | null> {
  const supabase = await createClient();

  const { data: mine } = await supabase
    .from("household_members")
    .select("household_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!mine) return null;

  const [{ data: household }, { data: members }] = await Promise.all([
    supabase.from("households").select("id, name, default_split").eq("id", mine.household_id).single(),
    supabase
      .from("household_members")
      .select("user_id, role, profiles(display_name, avatar_path)")
      .eq("household_id", mine.household_id)
      .order("joined_at"),
  ]);
  if (!household) return null;

  return {
    id: household.id,
    name: household.name,
    defaultSplit: household.default_split,
    members: (members ?? []).map((m) => ({
      userId: m.user_id,
      role: m.role,
      name: (m.profiles as { display_name?: string } | null)?.display_name || "Sem nome",
      avatarUrl: avatarUrl((m.profiles as { avatar_path?: string | null } | null)?.avatar_path),
    })),
  };
}

export async function getTransactions(householdId: string, from: string, to: string): Promise<Transaction[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select(
      "id, kind, amount_cents, description, occurred_on, paid_by, created_by, visibility, split_mode, categories(name), transaction_splits(user_id, share_cents)",
    )
    .eq("household_id", householdId)
    .gte("occurred_on", from)
    .lte("occurred_on", to)
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((t) => ({
    id: t.id,
    kind: t.kind,
    amountCents: Number(t.amount_cents),
    description: t.description,
    occurredOn: t.occurred_on,
    paidBy: t.paid_by,
    createdBy: t.created_by,
    visibility: t.visibility,
    splitMode: t.split_mode,
    category: (t.categories as { name?: string } | null)?.name ?? null,
    splits: ((t.transaction_splits ?? []) as { user_id: string; share_cents: number }[]).map((s) => ({
      userId: s.user_id,
      shareCents: Number(s.share_cents),
    })),
  }));
}

export async function getCategories(): Promise<Category[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, name, kind").order("name");
  return (data ?? []) as Category[];
}

export async function getBalance(): Promise<Balance[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("household_balance");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { user_id: string; net_cents: number }[]).map((b) => ({
    userId: b.user_id,
    netCents: Number(b.net_cents),
  }));
}

/** Renda mensal da própria pessoa (o parceiro não tem acesso). */
export async function getMyIncome(): Promise<number | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("member_incomes").select("monthly_income_cents").maybeSingle();
  return data ? Number(data.monthly_income_cents) : null;
}
