"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { requireUser } from "@/lib/data";

export type AcceptState = { error?: string };

export async function acceptInvite(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  const user = await requireUser();
  const token = String(formData.get("token") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  if (!displayName) return { error: "Diga como você quer ser chamado(a)." };

  const supabase = await createClient();
  await supabase.from("profiles").update({ display_name: displayName.slice(0, 60) }).eq("id", user.id);
  const { error } = await supabase.rpc("accept_invite", { p_token: token });
  if (error) return { error: friendlyError(error) };

  redirect("/painel");
}
