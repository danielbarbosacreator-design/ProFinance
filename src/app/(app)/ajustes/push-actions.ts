"use server";

import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/data";

/** Chave pública do servidor de notificações (null se ainda não configurado). */
export async function getPushPublicKey(): Promise<string | null> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("push_public_key");
  if (error) return null;
  return (data as string | null) ?? null;
}

type SubJSON = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

export async function savePushSubscription(sub: SubJSON, userAgent: string): Promise<{ error?: string }> {
  await requireUser();
  if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return { error: "Assinatura inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: sub.keys.p256dh,
    p_auth: sub.keys.auth,
    p_user_agent: userAgent.slice(0, 300),
  });
  return error ? { error: "Não foi possível ativar agora. Tente de novo." } : {};
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

export async function sendTestPush(): Promise<{ sent: number; error?: string }> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke<{ sent: number }>("push-test", { method: "POST" });
  if (error) return { sent: 0, error: "Não foi possível enviar o teste." };
  return { sent: data?.sent ?? 0 };
}
