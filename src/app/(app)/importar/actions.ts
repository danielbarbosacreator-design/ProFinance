"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/lib/data";
import { getEnvironments } from "@/lib/finance/data";
import { normalize } from "@/lib/import/parse";
import { createClient } from "@/lib/supabase/server";

export type CheckInput = { key: string; direction: "payable" | "receivable"; description: string; amountCents: number | null; referenceMonth: string };
export type CheckResult = Record<string, { month: string; why: "importado" | "parecido" }>;

const MONTH = /^\d{4}-\d{2}-01$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** O que já está no app: mesma chave de importação, ou mesma conta (nome e tipo) no mesmo mês. */
export async function checkImport(items: CheckInput[]): Promise<CheckResult> {
  await requireUser();
  const list = items.slice(0, 500).filter((i) => MONTH.test(i.referenceMonth));
  const months = [...new Set(list.map((i) => i.referenceMonth))];
  if (!months.length) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("bills")
    .select("description, direction, amount_cents, reference_month, source_key, status")
    .in("reference_month", months)
    .neq("status", "canceled");
  const rows = data ?? [];
  const keys = new Set(rows.map((r) => r.source_key).filter(Boolean));
  const byName = new Map<string, (number | null)[]>();
  for (const r of rows) {
    const k = `${r.reference_month}|${r.direction}|${normalize(r.description)}`;
    byName.set(k, [...(byName.get(k) ?? []), r.amount_cents === null ? null : Number(r.amount_cents)]);
  }
  const out: CheckResult = {};
  for (const i of list) {
    if (keys.has(i.key)) {
      out[i.key] = { month: i.referenceMonth, why: "importado" };
      continue;
    }
    const amounts = byName.get(`${i.referenceMonth}|${i.direction}|${normalize(i.description)}`);
    if (amounts && amounts.some((a) => a === null || i.amountCents === null || a === i.amountCents)) {
      out[i.key] = { month: i.referenceMonth, why: "parecido" };
    }
  }
  return out;
}

export type ImportItem = {
  key: string;
  direction: "payable" | "receivable";
  description: string;
  amountCents: number | null;
  referenceMonth: string;
  dueDate: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
  notes: string | null;
  paidOn: string | null;
};

export type ImportResult = { inserted: number; insertedCents: number; skipped: number; skippedCents: number; error?: string };

export async function runImport(environmentId: string, items: ImportItem[]): Promise<ImportResult> {
  await requireUser();
  const fail = (error: string): ImportResult => ({ inserted: 0, insertedCents: 0, skipped: 0, skippedCents: 0, error });
  if (!items.length) return fail("Marque pelo menos um item.");
  if (items.length > 500) return fail("No máximo 500 itens por vez. Importe um período menor.");

  const rows = [];
  for (const i of items) {
    const description = String(i.description ?? "").trim();
    if (!description) return fail("Tem item sem descrição. Corrija antes de salvar.");
    if (i.amountCents !== null && (!Number.isSafeInteger(i.amountCents) || i.amountCents <= 0)) return fail(`Valor inválido em "${description}".`);
    if (!MONTH.test(i.referenceMonth)) return fail("Mês inválido.");
    if (i.dueDate && !ISO.test(i.dueDate)) return fail(`Data inválida em "${description}".`);
    if (i.paidOn && (!ISO.test(i.paidOn) || i.amountCents === null)) return fail(`"${description}" precisa de valor.`);
    const instOk = i.installmentNumber && i.installmentTotal && i.installmentNumber <= i.installmentTotal;
    rows.push({
      key: i.key,
      direction: i.direction === "receivable" ? "receivable" : "payable",
      description: description.slice(0, 120),
      amount_cents: i.amountCents,
      reference_month: i.referenceMonth,
      due_date: i.dueDate,
      installment_number: instOk ? i.installmentNumber : null,
      installment_total: instOk ? i.installmentTotal : null,
      notes: i.notes ? i.notes.slice(0, 500) : null,
      paid_on: i.paidOn,
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_bills", { p_environment: environmentId, p_items: rows });
  if (error) {
    if (error.message.includes("invalid_environment")) return fail("Escolha onde os itens vão entrar.");
    if (error.message.includes("invalid_key")) return fail("Arquivo com item inválido. Tente de novo.");
    return fail("Não foi possível salvar. Nada foi importado; tente de novo.");
  }
  refresh();
  const r = data as { inserted: number; inserted_cents: number; skipped: number; skipped_cents: number };
  return { inserted: r.inserted, insertedCents: Number(r.inserted_cents), skipped: r.skipped, skippedCents: Number(r.skipped_cents) };
}

/** Onde as contas faladas no "+" podem entrar (o primeiro é o padrão). */
export async function quickEnvironments(): Promise<{ id: string; name: string }[]> {
  await requireUser();
  const envs = await getEnvironments();
  return envs.map((e) => ({ id: e.id, name: e.name }));
}
