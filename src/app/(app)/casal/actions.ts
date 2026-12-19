"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { parseBRL } from "@/lib/money";
import { requireUser } from "@/lib/data";

export type AddState = { error?: string; savedAt?: number };

const SPLITS = ["equal", "proportional", "custom", "individual"] as const;

export async function addTransaction(_prev: AddState, formData: FormData): Promise<AddState> {
  const user = await requireUser();
  const kind = formData.get("kind") === "income" ? "income" : "expense";
  const amount = parseBRL(String(formData.get("amount") ?? ""));
  const description = String(formData.get("description") ?? "").trim();
  const occurredOn = String(formData.get("occurred_on") ?? "");
  const paidBy = String(formData.get("paid_by") ?? user.id);
  const isPrivate = formData.get("private") === "on";
  const splitRaw = String(formData.get("split_mode") ?? "equal");
  const split = (SPLITS as readonly string[]).includes(splitRaw) ? splitRaw : "equal";
  const categoryId = String(formData.get("category_id") ?? "") || null;

  if (!amount) return { error: "Digite um valor válido. Ex.: 89,90" };
  if (!description) return { error: "Descreva o lançamento." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) return { error: "Data inválida." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transaction", {
    p_kind: kind,
    p_amount_cents: amount,
    p_description: description.slice(0, 120),
    p_occurred_on: occurredOn,
    p_paid_by: kind === "income" ? user.id : paidBy,
    p_visibility: isPrivate ? "private" : "shared",
    p_split_mode: kind === "income" || isPrivate ? "individual" : split,
    p_category_id: categoryId,
  });
  if (error) return { error: friendlyError(error) };

  refresh();
  return { savedAt: Date.now() };
}

export async function deleteTransaction(id: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("transactions").delete().eq("id", id);
  refresh();
}

export async function settleUp(formData: FormData): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();
  const amount = Number(formData.get("amount_cents"));
  if (!Number.isSafeInteger(amount) || amount <= 0) return;

  await supabase.from("settlements").insert({
    household_id: String(formData.get("household_id")),
    from_user: String(formData.get("from_user")),
    to_user: String(formData.get("to_user")),
    amount_cents: amount,
    created_by: user.id,
    note: "Acerto pelo app",
  });
  refresh();
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
