import { sameBank } from "./bank-colors";

/** O que o app leu de um print (campos como texto do formulário), para conferir. */
export type PrintRead = {
  kind: "credit" | "bank";
  bank: string;
  amount: string;
  due: string;
  limit: string;
  free: string;
  closeDay: string;
  balance: string;
  note: { ok: boolean; text: string };
};

const FIELDS = [
  "amount",
  "due",
  "limit",
  "free",
  "closeDay",
  "balance",
] as const;

/**
 * Vários prints de uma vez: prints do mesmo banco e do mesmo tipo (ex.: um com a fatura, outro com o limite)
 * viram uma conferência só. Campo já lido não é trocado; só completa o que faltava. Sem banco lido, não junta.
 */
export function mergeReads(reads: PrintRead[]): PrintRead[] {
  const out: (PrintRead & { count: number })[] = [];
  for (const r of reads) {
    const same = r.bank
      ? out.find((o) => o.kind === r.kind && o.bank && sameBank(o.bank, r.bank))
      : undefined;
    if (!same) {
      out.push({ ...r, count: 1 });
      continue;
    }
    for (const f of FIELDS) if (!same[f] && r[f]) same[f] = r[f];
    same.count++;
    same.note = same.note.ok || r.note.ok ? { ok: true, text: "" } : same.note;
  }
  return out.map(({ count, ...r }) =>
    count > 1
      ? {
          ...r,
          note: r.note.ok
            ? {
                ok: true,
                text: `Juntei ${count} prints do ${r.bank}. Confira e salve.`,
              }
            : r.note,
        }
      : r,
  );
}
