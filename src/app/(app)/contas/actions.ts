"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/data";
import { sameBank } from "@/lib/finance/bank-colors";
import { parseBRL } from "@/lib/money";
import { todayISO } from "@/lib/dates";

export type ActionState = { error?: string; savedAt?: number };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ["open", "paid", "renegotiating", "canceled"] as const;

function friendly(msg?: string) {
  if (!msg) return "Algo deu errado. Tente de novo.";
  if (msg.includes("invalid_environment")) return "Ambiente inválido.";
  if (msg.includes("invalid_category")) return "Categoria inválida.";
  if (msg.includes("invalid_amount")) return "Valor inválido.";
  if (msg.includes("bill_canceled")) return "Essa conta está cancelada.";
  return "Não foi possível salvar. Tente de novo.";
}

export async function payBill(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();
  const billId = String(formData.get("bill_id") ?? "");
  const amount = parseBRL(String(formData.get("amount") ?? ""));
  const paidOn = String(formData.get("paid_on") ?? "");
  if (!amount) return { error: "Digite o valor pago." };
  if (!ISO.test(paidOn)) return { error: "Data inválida." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("register_payment", {
    p_bill: billId,
    p_amount_cents: amount,
    p_paid_on: paidOn,
    p_note: String(formData.get("note") ?? "").trim() || null,
  });
  if (error) return { error: friendly(error.message) };
  refresh();
  return { savedAt: Date.now() };
}

export async function deletePayment(paymentId: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("bill_payments").delete().eq("id", paymentId);
  refresh();
}

export async function setBillStatus(
  billId: string,
  status: (typeof STATUSES)[number],
): Promise<void> {
  await requireUser();
  if (!STATUSES.includes(status)) return;
  const supabase = await createClient();
  await supabase.from("bills").update({ status }).eq("id", billId);
  refresh();
}

export async function deleteBill(billId: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("bills").delete().eq("id", billId);
  redirect("/painel");
}

export async function saveBill(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "") || null;
  const householdId = String(formData.get("household_id") ?? "");
  const direction =
    formData.get("direction") === "receivable" ? "receivable" : "payable";
  const description = String(formData.get("description") ?? "").trim();
  const environmentId = String(formData.get("environment_id") ?? "");
  const categoryId = String(formData.get("category_id") ?? "") || null;
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const dueDate = String(formData.get("due_date") ?? "") || null;
  const refMonth = String(formData.get("reference_month") ?? "");
  const statusRaw = String(formData.get("status") ?? "open");
  const status = (STATUSES as readonly string[]).includes(statusRaw)
    ? statusRaw
    : "open";
  const instN = Number(formData.get("installment_number")) || null;
  const instT = Number(formData.get("installment_total")) || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const repeat = formData.get("repeat") === "on";
  const isFatura = formData.has("card_bank") && direction === "payable";
  const cardBank = isFatura
    ? String(formData.get("card_bank") ?? "")
        .trim()
        .slice(0, 40) || null
    : null;
  let cardOwner = isFatura
    ? String(formData.get("card_owner") ?? "") || null
    : null;

  if (isFatura && !cardBank) return { error: "Escolha o banco do cartão." };
  if (!description) return { error: "Descreva a conta." };
  const amount = amountRaw ? parseBRL(amountRaw) : null;
  if (amountRaw && amount === null)
    return {
      error: "Valor inválido. Ex.: 238,03 (ou deixe vazio se ainda não sabe)",
    };
  if (dueDate && !ISO.test(dueDate))
    return { error: "Data de vencimento inválida." };
  const referenceMonth = /^\d{4}-\d{2}$/.test(refMonth)
    ? `${refMonth}-01`
    : dueDate
      ? `${dueDate.slice(0, 7)}-01`
      : null;
  if (!referenceMonth) return { error: "Informe o mês da conta." };
  if (
    (instN && !instT) ||
    (!instN && instT) ||
    (instN && instT && instN > instT)
  ) {
    return { error: "Parcela inválida. Ex.: 3 de 12." };
  }

  const supabase = await createClient();
  if (cardOwner) {
    // dono do cartão precisa ser alguém do espaço
    const { data: member } = await supabase
      .from("household_members")
      .select("user_id")
      .eq("household_id", householdId)
      .eq("user_id", cardOwner)
      .maybeSingle();
    if (!member) cardOwner = null;
  }
  const fields = {
    direction,
    description: description.slice(0, 120),
    environment_id: environmentId,
    category_id: categoryId,
    amount_cents: amount,
    due_date: dueDate,
    reference_month: referenceMonth,
    status,
    installment_number: isFatura ? null : instN,
    installment_total: isFatura ? null : instT,
    notes: notes?.slice(0, 500) ?? null,
    card_bank: cardBank,
    card_owner: cardOwner,
  };

  if (id) {
    const { error } = await supabase.from("bills").update(fields).eq("id", id);
    if (error) return { error: friendly(error.message) };
    if (formData.has("repeat_present")) {
      const err = await syncRepeat(supabase, {
        billId: id,
        householdId,
        direction,
        description: fields.description,
        environmentId,
        categoryId,
        amount,
        dueDate,
        referenceMonth,
        userId: user.id,
        repeat,
        cardBank,
        cardOwner,
      });
      if (err) return { error: friendly(err) };
    }
    refresh();
    return { savedAt: Date.now() };
  }

  // Fatura de um cartão cadastrado em Cartões: vai para o cartão (uma conta por cartão e mês, sem duplicar).
  if (isFatura && cardBank && amount !== null && dueDate) {
    const { data: cards } = await supabase
      .from("bank_accounts")
      .select("id, institution, owner_id")
      .eq("kind", "credit");
    const matches = (cards ?? []).filter(
      (c) =>
        sameBank(String(c.institution), cardBank) &&
        (!cardOwner || c.owner_id === cardOwner),
    );
    if (matches.length === 1) {
      const { error } = await supabase.rpc("save_card_bill", {
        p_card: matches[0].id,
        p_amount_cents: amount,
        p_due: dueDate,
        p_free_cents: null,
        p_description: fields.description,
        p_merge: null,
      });
      if (error) return { error: friendly(error.message) };
      redirect(`/painel?mes=${dueDate.slice(0, 7)}`);
    }
  }

  let ruleId: string | null = null;
  if (repeat) {
    const { data: rule, error } = await supabase
      .from("recurring_rules")
      .insert({
        household_id: householdId,
        environment_id: environmentId,
        direction,
        description: fields.description,
        category_id: categoryId,
        amount_cents: amount,
        day_of_month: dueDate ? Number(dueDate.slice(8, 10)) : null,
        starts_on: referenceMonth,
        created_by: user.id,
        card_bank: cardBank,
        card_owner: cardOwner,
      })
      .select("id")
      .single();
    if (error) return { error: friendly(error.message) };
    ruleId = rule.id;
  }

  const { error } = await supabase.from("bills").insert({
    ...fields,
    household_id: householdId,
    created_by: user.id,
    recurring_rule_id: ruleId,
  });
  if (error) return { error: friendly(error.message) };

  redirect(`/painel?mes=${referenceMonth.slice(0, 7)}`);
}

/** Remove a conta sem sair da tela (usado na lista da tela inicial). */
export async function removeBill(billId: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("bills").delete().eq("id", billId);
  refresh();
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/**
 * Liga/desliga "todo mês" numa conta já existente.
 * Uma regra nova começa no mês seguinte, para não duplicar o lançamento do mês atual.
 */
async function syncRepeat(
  supabase: Supa,
  r: {
    billId: string;
    householdId: string;
    direction: "payable" | "receivable";
    description: string;
    environmentId: string;
    categoryId: string | null;
    amount: number | null;
    dueDate: string | null;
    referenceMonth: string;
    userId: string;
    repeat: boolean;
    cardBank?: string | null;
    cardOwner?: string | null;
  },
): Promise<string | null> {
  const { data: cur } = await supabase
    .from("bills")
    .select("recurring_rule_id")
    .eq("id", r.billId)
    .maybeSingle();
  let ruleId: string | null = cur?.recurring_rule_id ?? null;
  if (!ruleId) {
    const { data: match } = await supabase
      .from("recurring_rules")
      .select("id")
      .eq("household_id", r.householdId)
      .eq("direction", r.direction)
      .eq("description", r.description)
      .eq("active", true)
      .limit(1)
      .maybeSingle();
    ruleId = match?.id ?? null;
  }
  const day = r.dueDate ? Number(r.dueDate.slice(8, 10)) : null;
  if (r.repeat && !ruleId) {
    const [y, m] = r.referenceMonth.split("-").map(Number);
    const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const { error } = await supabase.from("recurring_rules").insert({
      household_id: r.householdId,
      environment_id: r.environmentId,
      direction: r.direction,
      description: r.description,
      category_id: r.categoryId,
      amount_cents: r.amount,
      day_of_month: day,
      starts_on: next,
      created_by: r.userId,
      card_bank: r.cardBank ?? null,
      card_owner: r.cardOwner ?? null,
    });
    return error?.message ?? null;
  }
  if (ruleId) {
    const { error } = await supabase
      .from("recurring_rules")
      .update(
        r.repeat
          ? {
              active: true,
              description: r.description,
              environment_id: r.environmentId,
              amount_cents: r.amount,
              day_of_month: day,
              card_bank: r.cardBank ?? null,
              card_owner: r.cardOwner ?? null,
            }
          : { active: false },
      )
      .eq("id", ruleId);
    return error?.message ?? null;
  }
  return null;
}

/** Paga com um toque: registra o que falta da conta, com a data de hoje. Devolve o pagamento para poder desfazer. */
export async function payFull(
  billId: string,
): Promise<{ paymentId?: string; paidCents?: number; error?: string }> {
  await requireUser();
  const supabase = await createClient();
  const { data: bill } = await supabase
    .from("bills")
    .select("amount_cents, status, bill_payments(amount_cents)")
    .eq("id", billId)
    .maybeSingle();
  if (!bill) return { error: "Conta não encontrada." };
  if (bill.amount_cents === null)
    return { error: "Essa conta está sem valor. Informe o valor para pagar." };
  const paid = (bill.bill_payments ?? []).reduce(
    (s: number, p: { amount_cents: number }) => s + Number(p.amount_cents),
    0,
  );
  const rest = Number(bill.amount_cents) - paid;
  if (rest <= 0) return { error: "Essa conta já está paga." };

  const { data: paymentId, error } = await supabase.rpc("register_payment", {
    p_bill: billId,
    p_amount_cents: rest,
    p_paid_on: todayISO(),
    p_note: null,
  });
  if (error || !paymentId) return { error: friendly(error?.message) };
  refresh();
  return { paymentId: paymentId as string, paidCents: rest };
}

/** Desfaz um pagamento feito agora há pouco (a conta volta a ficar pendente). */
export async function undoPayment(paymentId: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("bill_payments").delete().eq("id", paymentId);
  refresh();
}

/** Informa o valor de uma conta que estava "a informar". */
export async function setBillAmount(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();
  const billId = String(formData.get("bill_id") ?? "");
  const amount = parseBRL(String(formData.get("amount") ?? ""));
  if (!amount) return { error: "Digite o valor. Ex.: 238,03" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("bills")
    .update({ amount_cents: amount })
    .eq("id", billId);
  if (error) return { error: friendly(error.message) };
  refresh();
  return { savedAt: Date.now() };
}

/** Pagamento visto no banco: marca paga/recebida com a data e o valor da movimentação. */
export async function confirmBankPayment(
  billId: string,
  txId: string,
): Promise<{ error?: string }> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_bank_payment", {
    p_bill: billId,
    p_tx: txId,
  });
  refresh();
  if (!error) return {};
  if (error.message.includes("bill_not_open"))
    return { error: "Essa conta já não está em aberto." };
  if (error.message.includes("tx_already_used"))
    return { error: "Esse pagamento já foi ligado a outra conta." };
  return { error: "Não foi possível marcar agora. Tente de novo." };
}

/** "Não é essa": a sugestão não volta. */
export async function dismissBankMatch(
  billId: string,
  txId: string,
): Promise<{ error?: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: bill } = await supabase
    .from("bills")
    .select("household_id")
    .eq("id", billId)
    .maybeSingle();
  if (!bill) return { error: "Conta não encontrada." };
  const { error } = await supabase.from("bank_match_dismissals").insert({
    household_id: bill.household_id,
    bill_id: billId,
    bank_tx_id: txId,
    created_by: user.id,
  });
  refresh();
  return error && !error.message.includes("duplicate")
    ? { error: "Não foi possível agora." }
    : {};
}
