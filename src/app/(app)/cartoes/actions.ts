"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/data";
import { isUuid, parseItemIds, syncErrorMessage } from "@/lib/finance/banks";

export type ConnectState = { error?: string; ok?: boolean; at?: number; values?: { clientId: string; itemIds: string } };

type SyncResult = { ok: boolean; error?: string; accounts?: number };

async function runSync(): Promise<SyncResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke<SyncResult>("pluggy-sync", { method: "POST" });
  if (error || !data) return { ok: false, error: "erro" };
  return data;
}

/**
 * Guarda as chaves do MeuPluggy de quem está logado (o Secret vai direto para o cofre
 * criptografado do banco) e já busca os dados.
 */
export async function savePluggyLink(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  await requireUser();
  const clientId = String(formData.get("client_id") ?? "").trim();
  const secret = String(formData.get("client_secret") ?? "").trim();
  const rawItems = String(formData.get("item_ids") ?? "").slice(0, 2000);
  const itemIds = parseItemIds(rawItems);
  // Em caso de erro o formulário volta preenchido, menos o Secret (nunca é devolvido).
  const fail = (error: string): ConnectState => ({ error, at: Date.now(), values: { clientId, itemIds: rawItems } });

  if (!isUuid(clientId)) return fail("O Client ID tem o formato 00000000-0000-0000-0000-000000000000. Confira e cole de novo.");
  if (/[•●*]/.test(secret)) return fail("Você colou o Secret escondido (só bolinhas). No MeuPluggy, toque para mostrar ou copiar o Secret de verdade e cole de novo.");
  if (secret.length < 10) return fail("Cole o Client Secret completo.");
  const again = formData.get("again") === "1"; // trocando chaves: sem IDs novos, mantém os atuais
  if (!itemIds.length && !again) return fail("Cole pelo menos um ID de conexão (itemId).");
  if (itemIds.length > 10) return fail("No máximo 10 conexões.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_pluggy_link", {
    p_client_id: clientId,
    p_client_secret: secret,
    p_item_ids: itemIds,
  });
  if (error) {
    if (error.message.includes("no_household")) return fail("Crie seu espaço antes de conectar os bancos.");
    return fail("Não foi possível guardar as chaves. Confira e tente de novo.");
  }

  const res = await runSync();
  refresh();
  if (!res.ok) return fail(syncErrorMessage(res.error) ?? "Chaves guardadas, mas o banco não respondeu. Tente atualizar.");
  return { ok: true, at: Date.now() };
}

export async function syncNow(): Promise<{ error?: string; note?: string }> {
  await requireUser();
  const res = await runSync();
  refresh();
  if (res.ok) return {};
  if (res.error === "sem_ligacao") return { error: "Você ainda não conectou seus bancos." };
  return { error: syncErrorMessage(res.error) ?? "Não foi possível atualizar." };
}

export async function disconnectBanks(): Promise<{ error?: string }> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_pluggy_link");
  refresh();
  return error ? { error: "Não foi possível desconectar agora." } : {};
}

export type CloseDayState = { error?: string; ok?: boolean; at?: number };

/** Dia em que o cartão fecha (o banco não manda pelo Open Finance). Vazio apaga. */
export async function setCloseDay(_prev: CloseDayState, formData: FormData): Promise<CloseDayState> {
  await requireUser();
  const id = String(formData.get("account_id") ?? "");
  const raw = String(formData.get("close_day") ?? "").trim();
  const day = raw === "" ? null : Number(raw);
  if (!isUuid(id)) return { error: "Cartão inválido." };
  if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) return { error: "Digite um dia de 1 a 31." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_card_close_day", { p_account: id, p_day: day });
  if (error) return { error: "Não foi possível salvar. Tente de novo." };
  refresh();
  return { ok: true, at: Date.now() };
}
