"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { parseBRL } from "@/lib/money";
import { requireUser } from "@/lib/data";

export type FormState = { error?: string };

export async function createHousehold(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const incomeRaw = String(formData.get("income") ?? "").trim();

  if (!displayName) return { error: "Diga como você quer ser chamado(a)." };
  if (!name) return { error: "Dê um nome para o seu espaço." };
  const income = incomeRaw ? parseBRL(incomeRaw) : null;
  if (incomeRaw && income === null) return { error: "Renda inválida. Ex.: 4.500,00" };

  const supabase = await createClient();
  await supabase.from("profiles").update({ display_name: displayName.slice(0, 60) }).eq("id", user.id);
  const { error } = await supabase.rpc("create_household", {
    p_name: name.slice(0, 80),
    p_monthly_income_cents: income,
  });
  if (error) return { error: friendlyError(error) };

  redirect("/inicio");
}

export async function createInvite(): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.rpc("create_invite");
  refresh();
}
