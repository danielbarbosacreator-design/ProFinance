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

const hasCard = (r: PrintRead) =>
  !!(r.amount || r.due || r.limit || r.free || r.closeDay);

const BILL = ["amount", "due", "closeDay", "closeOn"] as const;
const OTHER = ["limit", "free", "balance"] as const;

/** A fatura que importa entre duas: a próxima a vencer a partir de hoje; sem vencimento, fica a primeira. */
function betterBill(a: PrintRead, b: PrintRead, today: string): boolean {
  if (!b.amount) return false;
  if (!a.amount) return true;
  const aNext = !!a.due && a.due >= today;
  const bNext = !!b.due && b.due >= today;
  if (bNext && !aNext) return !a.due || a.due < today;
  return aNext && bNext && b.due < a.due;
}

/**
 * Vários prints de uma vez: tudo do mesmo banco (faturas, limite e saldo da conta) vira uma conferência só.
 * - Prints sem o nome do banco (tela de fatura, de limite) vão para o banco lido nos outros, quando só um aparece.
 * - Entre várias faturas (dezembro paga, janeiro, fevereiro), fica a próxima a pagar.
 * - Limite e saldo já lidos não são trocados; só completa o que faltava. Sem banco nenhum, não junta.
 */
export function mergeReads(reads: PrintRead[], today: string): PrintRead[] {
  const banks: string[] = [];
  for (const r of reads)
    if (r.bank && !banks.some((b) => sameBank(b, r.bank))) banks.push(r.bank);
  const only = banks.length === 1 ? banks[0] : "";
  const out: (PrintRead & { count: number })[] = [];
  for (const raw of reads) {
    const r = !raw.bank && only ? { ...raw, bank: only } : raw;
    const same = r.bank
      ? out.find((o) => o.bank && sameBank(o.bank, r.bank))
      : undefined;
    if (!same) {
      out.push({ ...r, count: 1 });
      continue;
    }
    if (betterBill(same, r, today)) for (const f of BILL) same[f] = r[f];
    else
      for (const f of BILL)
        if (!same[f] && r[f] && (!same.amount || !r.amount)) same[f] = r[f];
    for (const f of OTHER) if (!same[f] && r[f]) same[f] = r[f];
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
 * Bancos com prazo fixo entre fechamento e vencimento, informado pelo próprio banco.
 * Nubank: fecha sempre 7 dias corridos antes do vencimento (blog.nubank.com.br).
 */
const CLOSE_TO_DUE: [string, number][] = [["Nubank", 7]];

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

/**
 * O print do cartão não mostra o vencimento (ex.: Nubank mostra só o fechamento). Nesta ordem:
 * 1) regra do banco a partir do fechamento lido; 2) dia de vencimento já guardado no cartão, depois do
 * fechamento; 3) fica vazio para a pessoa informar. Nunca inventa.
 */
export function fillDue(
  r: PrintRead,
  savedDueDay: number | null,
  today: string,
): PrintRead {
  if (r.kind === "bank" || !r.amount || r.due) return r;
  const join = (t: string) => `${r.note.text ? `${r.note.text} ` : ""}${t}`;
  const gap = CLOSE_TO_DUE.find(([b]) => sameBank(b, r.bank))?.[1];
  if (gap && r.closeOn) {
    const due = addDays(r.closeOn, gap);
    return {
      ...r,
      due,
      note: {
        ok: r.note.ok,
        text: join(
          `O print não mostra o vencimento: no ${r.bank} a fatura vence ${gap} dias depois de fechar, ${due.slice(8, 10)}/${due.slice(5, 7)}.`,
        ),
      },
    };
  }
  if (!savedDueDay)
    return {
      ...r,
      note: {
        ok: false,
        text: "O print não mostra quando a fatura vence. Informe o vencimento abaixo.",
      },
    };
  const base = r.closeOn ? addDays(r.closeOn, 1) : today;
  return {
    ...r,
    due: nextDue(savedDueDay, base),
    note: {
      ok: r.note.ok,
      text: join(
        `O vencimento não aparece no print: usei o dia ${savedDueDay}, que já está no cartão.`,
      ),
    },
  };
}
