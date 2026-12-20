// Cor oficial de cada banco (só a cor e o nome; sem logo nem arte do cartão, que são marcas registradas).
// Nubank, Sicredi e Santander: as mesmas cores que os bancos usam nos próprios apps.

import { normalize } from "../import/parse";
import type { Bill } from "./calc";

const COLORS: [RegExp, string][] = [
  [/^(nubank|nu)\b/, "#8a0fbe"],
  [/^sicredi\b/, "#3fa110"],
  [/^santander\b/, "#cc0000"],
  [/^itau\b/, "#ec7000"],
  [/^bradesco\b/, "#cc092f"],
  [/^inter\b/, "#ff7a00"],
  [/^c6\b/, "#2b2b2b"],
  [/^caixa\b/, "#005ca9"],
  [/^(banco do brasil|bb)\b/, "#fcfc30"],
  [/^mercado ?pago\b/, "#00b1ea"],
  [/^picpay\b/, "#21c25e"],
  [/^sicoob\b/, "#00a091"],
];

export function bankColor(bank: string | null | undefined): string | null {
  if (!bank) return null;
  const n = normalize(bank);
  return COLORS.find(([re]) => re.test(n))?.[1] ?? null;
}

/** Banco da fatura: o escolhido no formulário, ou tirado do nome ("F01 Nubank", "Fatura Itaú · Ana", "Nubank | Daniel"). */
export function billBank(
  bill: Pick<Bill, "description" | "cardBank">,
): string | null {
  if (bill.cardBank) return bill.cardBank;
  const d = bill.description.trim();
  const named = d.match(/^(?:f\d{1,2}|fatura)\s+(.+)$/i)?.[1] ?? d;
  return bankColor(named) ? named : null;
}

/** Mesmo banco? "Nubank" = "Nubank Amor" = "nubank" (o resto do nome costuma ser o dono). */
export function sameBank(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a || !b) return false;
  const x = normalize(a);
  const y = normalize(b);
  return (
    !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `))
  );
}
