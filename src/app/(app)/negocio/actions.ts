"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/data";
import { parseBRL } from "@/lib/money";

export type EntryState = { error?: string; savedAt?: number };
const TYPES = ["revenue", "ad_spend", "platform_fee", "operating_cost", "withdrawal"] as const;

export async function addEntry(_prev: EntryState, formData: FormData): Promise<EntryState> {
  const user = await requireUser();
  const type = String(formData.get("type") ?? "");
  const amount = parseBRL(String(formData.get("amount") ?? ""));
  const date = String(formData.get("entry_date") ?? "");
  if (!(TYPES as readonly string[]).includes(type)) return { error: "Escolha o tipo." };
  if (!amount) return { error: "Digite um valor válido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Data inválida." };

  const supabase = await createClient();
  const { error } = await supabase.from("business_entries").insert({
    household_id: String(formData.get("household_id")),
    environment_id: String(formData.get("environment_id")),
    entry_date: date,
    type,
    source: String(formData.get("source") ?? "").trim().slice(0, 60) || null,
    is_recurring: type === "revenue" && formData.get("is_recurring") === "on",
    amount_cents: amount,
    notes: String(formData.get("notes") ?? "").trim().slice(0, 300) || null,
    created_by: user.id,
  });
  if (error) return { error: "Não foi possível salvar. Tente de novo." };
  refresh();
  return { savedAt: Date.now() };
}

export async function deleteEntry(id: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("business_entries").delete().eq("id", id);
  refresh();
}
