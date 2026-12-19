"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseBRL } from "@/lib/money";
import { getHousehold, requireUser } from "@/lib/data";

export type SettingsState = { error?: string; savedAt?: number };

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const incomeRaw = String(formData.get("income") ?? "").trim();
  const defaultSplit = formData.get("default_split") === "proportional" ? "proportional" : "equal";

  if (!displayName) return { error: "O nome não pode ficar vazio." };
  const income = incomeRaw ? parseBRL(incomeRaw) : null;
  if (incomeRaw && income === null) return { error: "Renda inválida. Ex.: 4.500,00" };

  const supabase = await createClient();
  const household = await getHousehold(user.id);

  const results = await Promise.all([
    supabase.from("profiles").update({ display_name: displayName.slice(0, 60) }).eq("id", user.id),
    income === null
      ? supabase.from("member_incomes").delete().eq("user_id", user.id)
      : supabase.from("member_incomes").upsert({ user_id: user.id, monthly_income_cents: income, updated_at: new Date().toISOString() }),
    household
      ? supabase.from("households").update({ default_split: defaultSplit }).eq("id", household.id)
      : Promise.resolve({ error: null }),
  ]);
  if (results.some((r) => r.error)) return { error: "Não foi possível salvar. Tente de novo." };

  refresh();
  return { savedAt: Date.now() };
}
