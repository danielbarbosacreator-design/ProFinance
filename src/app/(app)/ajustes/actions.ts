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
  const householdName = String(formData.get("household_name") ?? "").trim();

  if (!displayName) return { error: "O nome não pode ficar vazio." };
  const income = incomeRaw ? parseBRL(incomeRaw) : null;
  if (incomeRaw && income === null) return { error: "Renda inválida. Ex.: 4.500,00" };

  const supabase = await createClient();
  const household = await getHousehold(user.id);

  // Renda e divisão só mudam se vierem no formulário (a tela de Ajustes não mostra mais esses campos;
  // os valores já salvos ficam como estão).
  const hasIncome = formData.has("income");
  const hasSplit = formData.has("default_split");
  const householdUpdate = {
    ...(hasSplit ? { default_split: defaultSplit } : {}),
    ...(householdName ? { name: householdName.slice(0, 80) } : {}),
  };

  const results = await Promise.all([
    supabase.from("profiles").update({ display_name: displayName.slice(0, 60) }).eq("id", user.id),
    !hasIncome
      ? Promise.resolve({ error: null })
      : income === null
        ? supabase.from("member_incomes").delete().eq("user_id", user.id)
        : supabase.from("member_incomes").upsert({ user_id: user.id, monthly_income_cents: income, updated_at: new Date().toISOString() }),
    household && Object.keys(householdUpdate).length
      ? supabase.from("households").update(householdUpdate).eq("id", household.id)
      : Promise.resolve({ error: null }),
  ]);
  if (results.some((r) => r.error)) return { error: "Não foi possível salvar. Tente de novo." };

  refresh();
  return { savedAt: Date.now() };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function addEnvironment(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) return { error: "Crie seu espaço antes." };
  const name = String(formData.get("name") ?? "").trim();
  const kind = String(formData.get("kind") ?? "other");
  if (!name) return { error: "Dê um nome ao ambiente." };
  if (!["personal", "business", "other"].includes(kind)) return { error: "Tipo inválido." };

  const supabase = await createClient();
  const { error } = await supabase.from("environments").insert({ household_id: household.id, name: name.slice(0, 40), kind, sort: 10 });
  if (error) return { error: error.message.includes("duplicate") ? "Já existe um ambiente com esse nome." : "Não foi possível criar." };
  refresh();
  return { savedAt: Date.now() };
}

export async function saveEnvironmentBalance(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  await requireUser();
  const id = String(formData.get("environment_id") ?? "");
  const raw = String(formData.get("balance") ?? "").trim();
  const on = String(formData.get("balance_on") ?? "");
  const supabase = await createClient();

  if (!raw) {
    await supabase.from("environments").update({ opening_balance_cents: null, opening_balance_on: null }).eq("id", id);
    refresh();
    return { savedAt: Date.now() };
  }
  const negative = raw.startsWith("-");
  const body = raw.replace(/^-/, "").replace(/R\$|\s/g, "");
  const cents = /^0+([.,]0{1,2})?$/.test(body) ? 0 : parseBRL(body);
  if (cents === null) return { error: "Saldo inválido. Ex.: 1.250,00 ou -300,00" };
  if (!ISO.test(on)) return { error: "Data inválida." };
  const { error } = await supabase
    .from("environments")
    .update({ opening_balance_cents: negative ? -cents : cents, opening_balance_on: on })
    .eq("id", id);
  if (error) return { error: "Não foi possível salvar." };
  refresh();
  return { savedAt: Date.now() };
}

export async function saveGoal(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) return { error: "Crie seu espaço antes." };
  const startsOn = String(formData.get("starts_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "");
  const min = parseBRL(String(formData.get("min") ?? ""));
  const ideal = parseBRL(String(formData.get("ideal") ?? ""));
  if (!ISO.test(startsOn) || !ISO.test(endsOn) || endsOn < startsOn) return { error: "Período inválido." };
  if (!min || !ideal || ideal < min) return { error: "A meta ideal precisa ser maior ou igual à mínima." };

  const supabase = await createClient();
  const { error } = await supabase.from("profit_goals").insert({
    household_id: household.id,
    environment_id: String(formData.get("environment_id") ?? "") || null,
    starts_on: startsOn,
    ends_on: endsOn,
    daily_min_cents: min,
    daily_ideal_cents: ideal,
    objective: String(formData.get("objective") ?? "").trim().slice(0, 200) || null,
    created_by: user.id,
  });
  if (error) return { error: "Não foi possível salvar a meta." };
  refresh();
  return { savedAt: Date.now() };
}

export async function deleteGoal(id: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("profit_goals").delete().eq("id", id);
  refresh();
}

const AVATAR_MAX_BYTES = 512 * 1024;

/** Troca a foto: recebe a imagem já reduzida no aparelho (webp), guarda e apaga a anterior. */
export async function saveAvatar(formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) return { error: "Escolha uma foto." };
  const ext = file.type === "image/webp" ? "webp" : file.type === "image/jpeg" ? "jpg" : null;
  if (!ext || file.size > AVATAR_MAX_BYTES) return { error: "Foto inválida. Tente outra imagem." };

  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("avatar_path").eq("id", user.id).single();
  const path = `${user.id}/${crypto.randomUUID()}.${ext}`;

  const up = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (up.error) return { error: "Não foi possível enviar a foto. Tente de novo." };

  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", user.id);
  if (error) {
    await supabase.storage.from("avatars").remove([path]);
    return { error: "Não foi possível salvar a foto." };
  }
  if (profile?.avatar_path) await supabase.storage.from("avatars").remove([profile.avatar_path]);
  refresh();
  return { savedAt: Date.now() };
}

export async function removeAvatar(): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("avatar_path").eq("id", user.id).single();
  await supabase.from("profiles").update({ avatar_path: null }).eq("id", user.id);
  if (profile?.avatar_path) await supabase.storage.from("avatars").remove([profile.avatar_path]);
  refresh();
}
