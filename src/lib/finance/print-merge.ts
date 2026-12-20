import { sameBank } from "./bank-colors";
import { nextDue } from "./card-bill";

/** O que o app leu de um print (campos como texto do formulário), para conferir. */
export type PrintRead = {
  /** "both": conta e cartão do mesmo banco numa conferência só. */
  kind: "credit" | "bank" | "both";
  bank: string;
  amount: string;
  due: string;
  limit: string;
  free: string;
  closeDay: string;
  /** Data do fechamento lida no print (AAAA-MM-DD), para achar o vencimento quando o print não mostra. */
  closeOn: string;
  balance: string;
  note: { ok: boolean; text: string };
};

const FIELDS = [
  "amount",
  "due",
  "limit",
  "free",
  "closeDay",
  "closeOn",
  "balance",
] as const;

const hasCard = (r: PrintRead) =>
  !!(r.amount || r.due || r.limit || r.free || r.closeDay);

/**
 * Vários prints de uma vez: tudo do mesmo banco (fatura, limite e saldo da conta) vira uma conferência só.
 * Campo já lido não é trocado; só completa o que faltava. Sem banco lido, não junta.
 */
export function mergeReads(reads: PrintRead[]): PrintRead[] {
  const out: (PrintRead & { count: number })[] = [];
  for (const r of reads) {
    const same = r.bank
      ? out.find((o) => o.bank && sameBank(o.bank, r.bank))
      : undefined;
    if (!same) {
      out.push({ ...r, count: 1 });
      continue;
    }
    for (const f of FIELDS) if (!same[f] && r[f]) same[f] = r[f];
    if (same.kind !== r.kind) same.kind = "both";
    same.count++;
    same.note = same.note.ok || r.note.ok ? { ok: true, text: "" } : same.note;
  }
  return out.map(({ count, ...r }) => {
    // Conta e cartão juntos só quando há dados dos dois.
    const kind =
      r.kind === "both"
        ? hasCard(r)
          ? r.balance
            ? "both"
            : "credit"
          : "bank"
        : r.kind;
    return count > 1
      ? {
          ...r,
          kind,
          note: r.note.ok
            ? {
                ok: true,
                text: `Juntei ${count} prints do ${r.bank}. Confira e salve.`,
              }
            : r.note,
        }
      : { ...r, kind };
  });
}

/**
 * O print do cartão não mostra o vencimento (ex.: Nubank mostra só o fechamento): usa o dia de vencimento
 * já guardado no cartão, depois do fechamento lido. Sem dia guardado, fica vazio para a pessoa informar.
 */
export function fillDue(
  r: PrintRead,
  savedDueDay: number | null,
  today: string,
): PrintRead {
  if (r.kind === "bank" || !r.amount || r.due) return r;
  if (!savedDueDay)
    return {
      ...r,
      note: {
        ok: false,
        text: "O print não mostra quando a fatura vence. Informe o vencimento abaixo.",
      },
    };
  const base = r.closeOn
    ? new Date(Date.parse(r.closeOn) + 86400000).toISOString().slice(0, 10)
    : today;
  return {
    ...r,
    due: nextDue(savedDueDay, base),
    note: {
      ok: r.note.ok,
      text: `${r.note.text ? `${r.note.text} ` : ""}O vencimento não aparece no print: usei o dia ${savedDueDay}, que já está no cartão.`,
    },
  };
}
