// Cartão sem fatura informada no mês: aparece como "aguardando fatura", sem valor.
// Nada é inventado: o vencimento vem do dia salvo no cartão e a última fatura é só referência, fora do total.

import { billBank, sameBank } from "./bank-colors";
import type { BankAccount } from "./banks";
import type { Bill } from "./calc";

export type AwaitingBill = {
  cardId: string;
  bank: string;
  /** Vencimento neste mês pelo dia salvo no cartão; null se o cartão não tem o dia. */
  dueDate: string | null;
  /** Última fatura informada (referência, não entra no total). */
  lastCents: number | null;
};

function dayIn(ym: string, day: number) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/**
 * Cartões sem fatura neste mês. Só aguarda o que ainda vem: meses depois da última fatura informada no cartão;
 * no mês atual, só se o vencimento ainda não passou. Meses passados ficam como estão.
 */
export function awaitingCardBills(
  accounts: BankAccount[],
  monthBills: Pick<
    Bill,
    "direction" | "status" | "description" | "cardBank" | "cardOwner"
  >[],
  month: string,
  today: string,
): AwaitingBill[] {
  const ym = month.slice(0, 7);
  if (ym < today.slice(0, 7)) return [];
  return accounts
    .filter((c) => c.kind === "credit")
    .filter((c) => !c.billDueDate || ym > c.billDueDate.slice(0, 7))
    .filter(
      (c) =>
        !monthBills.some(
          (b) =>
            b.direction === "payable" &&
            b.status !== "canceled" &&
            sameBank(billBank(b), c.institution) &&
            (!b.cardOwner || b.cardOwner === c.ownerId),
        ),
    )
    .map((c) => ({
      cardId: c.id,
      bank: c.institution,
      dueDate: c.dueDay ? dayIn(ym, c.dueDay) : null,
      lastCents: c.billCents,
    }))
    .filter((a) => !a.dueDate || a.dueDate >= today)
    .sort((a, b) => ((a.dueDate ?? "9") < (b.dueDate ?? "9") ? -1 : 1));
}
