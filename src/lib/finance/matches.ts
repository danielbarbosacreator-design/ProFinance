// Pagamentos vistos no banco: qual movimentação do banco paga (ou recebe) qual conta do app.
// Regra conservadora: só sugere; a pessoa confirma. Valor igual sozinho não basta para conta a pagar
// (muita coisa tem o mesmo valor): precisa do nome parecido, ou ser a fatura do cartão daquele banco.

import { normalize } from "../import/parse";
import type { BankTx } from "./banks";

export type MatchBill = {
  id: string;
  direction: "payable" | "receivable";
  description: string;
  amountCents: number | null;
  dueDate: string | null;
  referenceMonth: string;
};

export type MatchTx = BankTx & {
  accountKind: "bank" | "credit";
  institution: string;
};

export type Suggestion = {
  bill: MatchBill;
  tx: MatchTx;
  sure: boolean;
  fillsAmount: boolean;
  why: "fatura" | "nome" | "valor";
};

const STOP = new Set([
  "amor",
  "conta",
  "contas",
  "fatura",
  "pagamento",
  "parcela",
  "parcelamento",
  "parcelamentos",
  "entrada",
  "mensal",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "em",
  "para",
  "pra",
  "com",
  "no",
  "na",
  "os",
  "as",
  "um",
  "uma",
  "dra",
  "dr",
]);
const OWN_MOVES =
  /aplica[cç][aã]o|resgate|\brdb\b|caixinha|dinheiro guardado|mesma titularidade|transfer[eê]ncia entre contas/i;

function tokens(s: string): string[] {
  return normalize(s)
    .split(" ")
    .filter(
      (t) =>
        t.length >= 3 &&
        !STOP.has(t) &&
        !/^\d+$/.test(t) &&
        !/^f\d{1,2}$/.test(t),
    );
}

/** Nome parecido: uma palavra da conta aparece (pelo começo) na descrição do banco. "contabilidade" ~ "contabeis". */
export function nameOverlap(billDesc: string, txDesc: string): boolean {
  const theirs = normalize(txDesc)
    .split(" ")
    .filter((u) => u.length >= 3);
  return tokens(billDesc).some((t) => {
    const p = t.slice(0, Math.min(t.length, 6));
    return theirs.some(
      (u) => u.startsWith(p) || (u.length >= 6 && t.startsWith(u.slice(0, 6))),
    );
  });
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function inWindow(bill: MatchBill, day: string): boolean {
  if (bill.dueDate) {
    const before = bill.direction === "payable" ? 25 : 10;
    return (
      day >= addDays(bill.dueDate, -before) && day <= addDays(bill.dueDate, 15)
    );
  }
  return day >= bill.referenceMonth && day <= monthEnd(bill.referenceMonth);
}

/** Transferência para si mesmo (nome de quem é do espaço) ou guardar/resgatar dinheiro. */
function ownMove(tx: MatchTx, memberNames: string[]): boolean {
  const d = normalize(tx.description);
  const compact = d.replace(/ /g, "");
  // nome com espaço ("daniel barbosa") ou grudado ("adrielibernardo" ~ "ADRIELI BERNARDO SILVA")
  return (
    OWN_MOVES.test(tx.description) ||
    memberNames.some(
      (n) =>
        (n.includes(" ") && d.includes(n)) ||
        compact.includes(n.replace(/ /g, "")),
    )
  );
}

const instKey = (institution: string) =>
  normalize(institution).split(" ")[0] ?? "";

export function matchPayments(opts: {
  bills: MatchBill[];
  txs: MatchTx[];
  usedTxIds: Set<string>;
  dismissed: Set<string>; // `${billId}|${txId}`
  memberNames: string[]; // "daniel barbosa", "adriele silva"…
}): Suggestion[] {
  const names = opts.memberNames
    .map((n) => normalize(n).split(" ").slice(0, 2).join(" "))
    .filter((n) => n.includes(" ") || n.length >= 8); // só o primeiro nome é pouco para afirmar que é a própria pessoa
  const cands: { s: Suggestion; score: number; gap: number }[] = [];

  for (const bill of opts.bills) {
    const billNorm = normalize(bill.description);
    for (const tx of opts.txs) {
      if (
        opts.usedTxIds.has(tx.id) ||
        opts.dismissed.has(`${bill.id}|${tx.id}`) ||
        !inWindow(bill, tx.occurredOn)
      )
        continue;
      const exact =
        bill.amountCents !== null && bill.amountCents === tx.amountCents;
      const gap = Math.abs(
        Date.parse(tx.occurredOn) -
          Date.parse(bill.dueDate ?? bill.referenceMonth),
      );

      if (bill.direction === "payable") {
        // fatura do cartão: a conta cita o banco, e o banco mostra o pagamento da fatura
        const key = instKey(tx.institution);
        const citesBank = key.length >= 3 && billNorm.split(" ").includes(key);
        const billPayment =
          (tx.accountKind === "credit" && tx.direction === "in") ||
          (tx.accountKind === "bank" &&
            tx.direction === "out" &&
            /fatura/i.test(tx.description));
        if (citesBank && billPayment && (exact || bill.amountCents === null)) {
          cands.push({
            s: {
              bill,
              tx,
              sure: exact,
              fillsAmount: bill.amountCents === null,
              why: "fatura",
            },
            score: exact ? 100 : 70,
            gap,
          });
          continue;
        }
        if (
          tx.direction === "out" &&
          exact &&
          !ownMove(tx, names) &&
          nameOverlap(bill.description, tx.description)
        ) {
          cands.push({
            s: { bill, tx, sure: true, fillsAmount: false, why: "nome" },
            score: 95,
            gap,
          });
        }
      } else if (
        tx.direction === "in" &&
        tx.accountKind === "bank" &&
        exact &&
        !ownMove(tx, names)
      ) {
        const named = nameOverlap(bill.description, tx.description);
        cands.push({
          s: {
            bill,
            tx,
            sure: named,
            fillsAmount: false,
            why: named ? "nome" : "valor",
          },
          score: named ? 95 : 60,
          gap,
        });
      }
    }
  }

  // conta sem valor: o maior pagamento da fatura (um pagamento parcial pequeno não define o valor)
  cands.sort(
    (a, b) =>
      b.score - a.score ||
      (a.s.fillsAmount && b.s.fillsAmount
        ? b.s.tx.amountCents - a.s.tx.amountCents
        : 0) ||
      a.gap - b.gap,
  );
  const billsDone = new Set<string>();
  const txDone = new Set<string>();
  const out: Suggestion[] = [];
  for (const c of cands) {
    if (billsDone.has(c.s.bill.id) || txDone.has(c.s.tx.id)) continue;
    billsDone.add(c.s.bill.id);
    txDone.add(c.s.tx.id);
    out.push(c.s);
  }
  return out.sort((a, b) => (b.tx.occurredOn > a.tx.occurredOn ? 1 : -1));
}
