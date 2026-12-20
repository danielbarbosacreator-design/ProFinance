// Dinheiro sempre em centavos (inteiro). Nunca usar float para somar valores.

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}

/**
 * Converte o que a pessoa digitou em centavos.
 * Aceita "1.234,56", "1234,56", "1234.56", "R$ 12", "12,5".
 * Ponto seguido de exatamente 3 dígitos é separador de milhar ("1.234" = R$ 1.234,00).
 * Retorna null se não for um valor válido e positivo.
 */
export function parseBRL(input: string): number | null {
  let s = input.replace(/R\$/gi, "").replace(/\s/g, "").trim();
  if (!s || s.startsWith("-")) return null;

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");

  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") < s.lastIndexOf(".")) return null; // formato "1,234.56" não é aceito
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    if ((s.match(/,/g) ?? []).length > 1) return null;
    s = s.replace(",", ".");
  } else if (hasDot) {
    const parts = s.split(".");
    const last = parts[parts.length - 1];
    if (parts.length > 2 || last.length === 3) {
      if (!parts.slice(1).every((p) => p.length === 3)) return null;
      s = parts.join("");
    }
  }

  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ""] = s.split(".");
  const cents = Number(int) * 100 + Number(dec.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

/** Centavos no formato de campo de digitar ("1300,00"); vazio quando não há valor. */
export function centsToInput(c: number | null): string {
  return c === null ? "" : (c / 100).toFixed(2).replace(".", ",");
}
