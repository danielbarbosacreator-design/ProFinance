"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHousehold, requireUser } from "@/lib/data";
import { bankColor } from "@/lib/finance/bank-colors";
import { isUuid } from "@/lib/finance/banks";
import { parseBRL } from "@/lib/money";
import { firstName } from "./parts";

export type FormState = { error?: string; at?: number };

const fail = (error: string): FormState => ({ error, at: Date.now() });
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function day(v: string): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}
/** Valor em reais digitado ("1.300", "198,90"); vazio vira null. */
function money(v: string): number | null | "bad" {
  if (!v) return null;
  if (/^-?0+(?:[.,]0{1,2})?$/.test(v)) return 0;
  const neg = v.startsWith("-");
  const c = parseBRL(neg ? v.slice(1) : v);
  if (c === null) return "bad";
  return neg ? -c : c;
}

/** Cadastra ou edita um cartão de crédito ou uma conta. Tudo informado pela pessoa. */
export async function saveAccount(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) return fail("Crie seu espaço antes.");

  const id = text(formData, "id");
  if (id && !isUuid(id)) return fail("Cartão inválido.");
  const kind = text(formData, "kind") === "bank" ? "bank" : "credit";
  const institution = text(formData, "institution").slice(0, 40);
  if (!institution) return fail("Escolha o banco.");
  const ownerId = text(formData, "owner_id") || user.id;
  if (!household.members.some((m) => m.userId === ownerId))
    return fail("Escolha de quem é.");
  const envRaw = text(formData, "environment_id");
  const environmentId = envRaw && isUuid(envRaw) ? envRaw : null;

  const row: Record<string, unknown> = {
    owner_id: ownerId,
    institution,
    name: institution,
    environment_id: environmentId,
    brand_color: bankColor(institution),
  };

  if (kind === "credit") {
    const limit = money(text(formData, "limit"));
    const free = money(text(formData, "free"));
    const closeDay = day(text(formData, "close_day"));
    const dueDay = day(text(formData, "due_day"));
    if (limit === "bad" || limit === null || limit <= 0)
      return fail("Informe o limite do cartão.");
    if (free === "bad" || (free !== null && free < 0))
      return fail("Confira o limite livre.");
    if (free !== null && free > limit)
      return fail("O limite livre não pode passar do limite total.");
    if (!closeDay) return fail("Informe o dia em que a fatura fecha (1 a 31).");
    if (!dueDay) return fail("Informe o dia em que a fatura vence (1 a 31).");
    Object.assign(row, {
      credit_limit_cents: limit,
      close_day: closeDay,
      due_day: dueDay,
    });
    if (free !== null || !id) row.available_limit_cents = free;
  } else {
    const balance = money(text(formData, "balance"));
    if (balance === "bad" || balance === null)
      return fail("Informe o saldo da conta.");
    Object.assign(row, {
      balance_cents: balance,
      data_at: new Date().toISOString(),
    });
  }

  const supabase = await createClient();
  let savedId = id;
  if (id) {
    const { error } = await supabase
      .from("bank_accounts")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return fail("Não foi possível salvar. Tente de novo.");
  } else {
    const { data, error } = await supabase
      .from("bank_accounts")
      .insert({ ...row, household_id: household.id, kind })
      .select("id")
      .single();
    if (error || !data) return fail("Não foi possível salvar. Tente de novo.");
    savedId = data.id as string;
  }
  refresh();
  // Cartão novo já segue para informar a fatura (pode pular). Conta volta para a lista.
  if (kind === "credit" && !id)
    redirect(`/cartoes/${savedId}/atualizar?novo=1`);
  redirect(kind === "credit" ? `/cartoes/${savedId}` : "/cartoes");
}

export async function deleteAccount(id: string): Promise<{ error?: string }> {
  await requireUser();
  if (!isUuid(id)) return { error: "Cartão inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
  if (error) return { error: "Não foi possível remover agora." };
  refresh();
  redirect("/cartoes");
}

/** Fatura informada (digitada ou lida de print/PDF): grava no cartão e lança/atualiza a conta no Início. */
export async function saveCardBill(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) return fail("Crie seu espaço antes.");

  const id = text(formData, "id");
  if (!isUuid(id)) return fail("Cartão inválido.");
  const amount = money(text(formData, "amount"));
  if (amount === "bad" || amount === null || amount < 0)
    return fail("Informe o valor da fatura.");
  const due = text(formData, "due_date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return fail("Informe o vencimento.");
  const free = money(text(formData, "free"));
  if (free === "bad" || (free !== null && free < 0))
    return fail("Confira o limite livre.");

  const mergeRaw = text(formData, "merge");
  const merge = mergeRaw && isUuid(mergeRaw) ? mergeRaw : null;

  const supabase = await createClient();
  const { data: card } = await supabase
    .from("bank_accounts")
    .select("institution, owner_id")
    .eq("id", id)
    .maybeSingle();
  if (!card) return fail("Cartão não encontrado.");
  const owner = household.members.find((m) => m.userId === card.owner_id);
  const description =
    household.members.length > 1 && owner
      ? `Fatura ${card.institution} · ${firstName(owner.name)}`
      : `Fatura ${card.institution}`;

  const { error } = await supabase.rpc("save_card_bill", {
    p_card: id,
    p_amount_cents: amount,
    p_due: due,
    p_free_cents: free,
    p_description: description,
    p_merge: merge,
  });
  if (error) {
    if (error.message.includes("invalid_due"))
      return fail("Confira o vencimento.");
    if (error.message.includes("invalid_merge"))
      return fail(
        "Essa conta não é do mesmo mês do vencimento. Confira a data ou escolha que é outra fatura.",
      );
    if (error.message.includes("invalid_amount"))
      return fail("Confira o valor da fatura.");
    return fail("Não foi possível salvar. Tente de novo.");
  }
  refresh();
  redirect(`/cartoes/${id}?ok=fatura`);
}
