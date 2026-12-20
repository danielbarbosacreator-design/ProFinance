// Lê a fatura de um cartão a partir do texto de um print (OCR) ou de um PDF.
// Nunca chuta: o que não encontrar fica vazio e a pessoa preenche na tela de conferir.

import { normalize, parseDate, parseSignedAmount } from "../import/parse";
import { BANKS } from "./bank-list";

export type CardBillRead = {
  amountCents: number | null;
  dueDate: string | null;
  freeCents: number | null;
  /** Outros valores achados no texto, para escolher com um toque quando o total não veio claro. */
  candidates: number[];
};

const MONEY =
  /R\$\s*-?\s?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d{1,3}(?:\.\d{3})*,\d{2}/g;
const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

// Do rótulo mais confiável para o menos.
const TOTAL_LABELS = [
  "total da fatura",
  "valor da fatura",
  "total desta fatura",
  "total a pagar",
  "valor total",
  "fatura fechada",
  "fatura atual",
  "valor a pagar",
  "pagamento total",
];
const NOT_TOTAL =
  /minimo|limite|parcela|juros|anterior|proxima|futura|credito rotativo|saldo restante|encargos|iof|cet\b/;

/** Linha que é só um valor (o número grande em destaque, com o rótulo embaixo). */
const ONLY_MONEY =
  /^[<>\s-]*(?:R\$\s*)?-?\s?\d{1,3}(?:\.\d{3})*,\d{2}[<>\s]*$/;

function amountsIn(line: string): number[] {
  return (line.match(MONEY) ?? [])
    .map((m) => parseSignedAmount(m))
    .filter((c): c is number => c !== null && c > 0);
}

/**
 * Primeiro valor na própria linha do rótulo; senão o número em destaque logo acima (apps de banco
 * mostram o valor grande com o rótulo embaixo); senão as duas linhas seguintes.
 */
function amountNear(lines: string[], norm: string[], i: number): number | null {
  const own = amountsIn(lines[i]);
  if (own.length) return own[0];
  if (i > 0 && ONLY_MONEY.test(lines[i - 1])) {
    const above = amountsIn(lines[i - 1]);
    if (above.length) return above[0];
  }
  for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
    if (j > i && NOT_TOTAL.test(norm[j])) continue;
    const a = amountsIn(lines[j]);
    if (a.length) return a[0];
  }
  return null;
}

function dateIn(line: string, today: string): string | null {
  const full = line.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (full) return parseDate(full[0], today);
  const short = line.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (short) return dueYear(+short[1], +short[2], today);
  const n = normalize(line);
  const named = n.match(
    /\b(\d{1,2}) (?:de )?([a-z]{3})[a-z]*(?: (?:de )?(\d{4}))?/,
  );
  if (named) {
    const month = MONTHS.indexOf(named[2]) + 1;
    if (month > 0)
      return named[3]
        ? parseDate(`${named[1]}/${month}/${named[3]}`, today)
        : dueYear(+named[1], month, today);
  }
  return null;
}

/** Sem ano: o vencimento mais próximo a partir de um mês atrás (fatura recém-vencida ainda conta). */
function dueYear(day: number, month: number, today: string): string | null {
  const ty = +today.slice(0, 4);
  const floor = Date.parse(today) - 31 * 86400000;
  for (const y of [ty - 1, ty, ty + 1]) {
    const d = parseDate(`${day}/${month}/${y}`, today);
    if (d && Date.parse(d) >= floor) return d;
  }
  return null;
}

export function readCardBill(text: string, today: string): CardBillRead {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const norm = lines.map(normalize);

  let amountCents: number | null = null;
  for (const label of TOTAL_LABELS) {
    const i = norm.findIndex((l) => l.includes(label) && !/minimo/.test(l));
    if (i >= 0) {
      amountCents = amountNear(lines, norm, i);
      if (amountCents !== null) break;
    }
  }

  let freeCents: number | null = null;
  const fi = norm.findIndex(
    (l) =>
      l.includes("limite disponivel") ||
      l.includes("disponivel para compras") ||
      l.includes("disponivel para uso"),
  );
  if (fi >= 0) freeCents = amountNear(lines, norm, fi);
  else if (/fatura|limite/.test(norm.join(" "))) {
    // Tela do cartão: "R$ 198,90 disponível" (valor e palavra na mesma linha, sem "saldo").
    const k = norm.findIndex(
      (l, i) =>
        /\bdisponivel\b/.test(l) &&
        !/saldo/.test(l) &&
        amountsIn(lines[i]).length > 0,
    );
    if (k >= 0) freeCents = amountsIn(lines[k])[0];
  }

  let dueDate: string | null = null;
  for (let i = 0; i < norm.length && !dueDate; i++) {
    if (!/venc/.test(norm[i])) continue;
    dueDate =
      dateIn(lines[i], today) ??
      (lines[i + 1] ? dateIn(lines[i + 1], today) : null);
  }

  const seen = new Set<number>();
  const candidates: number[] = [];
  norm.forEach((l, i) => {
    if (/minimo|limite/.test(l)) return;
    for (const a of amountsIn(lines[i])) {
      if (!seen.has(a)) {
        seen.add(a);
        candidates.push(a);
      }
    }
  });
  candidates.sort((a, b) => b - a);

  return {
    amountCents,
    dueDate,
    freeCents,
    candidates: candidates.filter((c) => c !== amountCents).slice(0, 4),
  };
}

/** Próximo vencimento a partir de hoje para o dia informado (sugestão quando o print não traz a data). */
export function nextDue(dueDay: number, today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const last = (yy: number, mm: number) =>
    new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const pick = (yy: number, mm: number) =>
    `${yy}-${String(mm).padStart(2, "0")}-${String(Math.min(dueDay, last(yy, mm))).padStart(2, "0")}`;
  if (d <= Math.min(dueDay, last(y, m))) return pick(y, m);
  return m === 12 ? pick(y + 1, 1) : pick(y, m + 1);
}

/**
 * Telas que não escrevem o nome do banco: reconhece pelas palavras próprias do app.
 * Vem antes do nome porque a tela pode mostrar outro banco conectado (ex.: um atalho do Itaú no Nubank).
 */
const FINGERPRINTS: [string, RegExp][] = [
  [
    "Nubank",
    /\bnu ?(bank|pay|conta|invest)\b|\bnu limite\b|vantagens nu\b|\bcaixin(ha|has)?\b|\barea pix e\b/,
  ],
];

function bankOf(all: string): string | null {
  for (const [name, re] of FINGERPRINTS) if (re.test(all)) return name;
  return BANKS.find((b) => all.includes(` ${normalize(b)} `)) ?? null;
}

export type ScreenRead = CardBillRead & {
  /** Cartão (fatura/limite) ou conta (saldo); null quando o texto não deixa claro. */
  kind: "credit" | "bank" | null;
  bank: string | null;
  limitCents: number | null;
  closeDate: string | null;
  balanceCents: number | null;
};

function labeled(
  lines: string[],
  norm: string[],
  test: (l: string) => boolean,
): number | null {
  const i = norm.findIndex(test);
  return i >= 0 ? amountNear(lines, norm, i) : null;
}

/**
 * Print da tela do cartão ou da conta no app do banco (ou PDF da fatura/extrato):
 * o que der para ler — banco, fatura, vencimento, fechamento, limites ou saldo. Nada é chutado.
 */
export function readScreen(text: string, today: string): ScreenRead {
  const bill = readCardBill(text, today);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const norm = lines.map(normalize);
  const all = ` ${norm.join(" ")} `;

  // Sinais fortes de cada tela ("converter em saldo" numa tela de limite não faz dela uma conta).
  const credit =
    /fatura|limite (disponivel|aprovado|total|de credito)|ajuste de limite|disponivel para uso|cartao de credito/.test(
      all,
    );
  const account =
    /saldo (em conta|disponivel|atual|total)|conta corrente|^saldo\b/m.test(
      norm.join("\n"),
    );
  const kind = credit ? "credit" : account ? "bank" : null;

  const bank = bankOf(all);

  const limitCents = labeled(
    lines,
    norm,
    (l) =>
      /limite (total|de credito|do cartao|aprovado)/.test(l) &&
      !/disponivel/.test(l),
  );
  let closeDate: string | null = null;
  for (let i = 0; i < norm.length && !closeDate; i++) {
    if (/fecha/.test(norm[i]))
      closeDate =
        dateIn(lines[i], today) ??
        (lines[i + 1] ? dateIn(lines[i + 1], today) : null);
  }
  const balanceCents =
    labeled(lines, norm, (l) =>
      /saldo (disponivel|em conta|atual|final|total)/.test(l),
    ) ??
    (kind === "bank"
      ? labeled(lines, norm, (l) => /^saldo\b/.test(l) && !/anterior/.test(l))
      : null);

  return { ...bill, kind, bank, limitCents, closeDate, balanceCents };
}
