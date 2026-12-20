// Lê a fatura de um cartão a partir do texto de um print (OCR) ou de um PDF.
// Nunca chuta: o que não encontrar fica vazio e a pessoa preenche na tela de conferir.

import { normalize, parseDate, parseSignedAmount } from "../import/parse";
import { BANKS } from "./bank-list";

export type CardBillRead = {
  amountCents: number | null;
  dueDate: string | null;
  /** Fechamento da fatura escolhida, quando a tela mostra junto (ex.: "Fechamento: 01 de jan."). */
  billCloseDate?: string | null;
  /** O print mostra só fatura já paga (ex.: "Pagamento recebido"): nada a pagar nele. */
  onlyPaid?: boolean;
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
const ONLY_MONEY = /^[<>\s-]*(?:R\$\s*)?-?\s?\d{1,3}(?:\.\d{3})*,\d{2}[<>\s]*$/;

/**
 * Valores da linha. "pos": fatura e candidatos (maior que zero). "zero": limite livre (pode ser R$ 0,00).
 * "signed": saldo de conta (pode ser negativo, ex.: "-R$ 5.000,00" no cheque especial).
 * Negativo só com o menos colado no valor ("-R$") ou sozinho no começo da linha ("- R$ 982,38");
 * "Próximas faturas - R$ 326,56" é um separador, não um menos.
 */
function amountsIn(
  line: string,
  mode: "pos" | "zero" | "signed" = "pos",
): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(MONEY)) {
    const raw = m[0].trim();
    const before = line.slice(0, m.index);
    const minus =
      /^[-−]/.test(raw) || /[-−]$/.test(before) || /^\s*[-−]\s*$/.test(before);
    const digits = raw.replace(/^[-−]\s*/, "");
    let c = /^[^\d]*0,00$/.test(digits) ? 0 : parseSignedAmount(digits);
    if (c === null) continue;
    if (minus) c = -Math.abs(c);
    if (mode === "pos" ? c > 0 : mode === "zero" ? c >= 0 : true) out.push(c);
  }
  return out;
}

/**
 * Primeiro valor na própria linha do rótulo; senão o número em destaque logo acima (apps de banco
 * mostram o valor grande com o rótulo embaixo); senão as duas linhas seguintes.
 */
function amountNear(
  lines: string[],
  norm: string[],
  i: number,
  mode: "pos" | "zero" | "signed" = "pos",
): number | null {
  const own = amountsIn(lines[i], mode);
  if (own.length) return own[0];
  if (i > 0 && ONLY_MONEY.test(lines[i - 1])) {
    const above = amountsIn(lines[i - 1], mode);
    if (above.length) return above[0];
  }
  for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
    if (NOT_TOTAL.test(norm[j])) continue;
    const a = amountsIn(lines[j], mode);
    if (a.length) return a[0];
  }
  return null;
}

/** Rótulos fortes de PDF de fatura (vêm antes da leitura por blocos da tela do app). */
const PDF_LABELS = TOTAL_LABELS.slice(0, 5);
/** Cabeçalho de cada fatura numa tela de app ("Próximas faturas", no plural, é soma de parcelas: fica de fora). */
const BLOCK =
  /fatura fechada|fatura atual|fatura aberta|fatura em aberto|proxima fatura(?!s)/;

export type BillBlock = {
  amount: number | null;
  due: string | null;
  close: string | null;
  paid: boolean;
};

/** Cada fatura que a tela mostra: valor, vencimento, fechamento e se já foi paga. */
function billBlocks(
  lines: string[],
  norm: string[],
  today: string,
): BillBlock[] {
  const starts = norm
    .map((l, i) => (BLOCK.test(l) && !/minimo/.test(l) ? i : -1))
    .filter((i) => i >= 0);
  return starts.map((i, k) => {
    const end = Math.min(starts[k + 1] ?? lines.length, i + 8);
    let due: string | null = null;
    let close: string | null = null;
    let paid = false;
    for (let j = i; j < end; j++) {
      if (!due && /venc/.test(norm[j]))
        due =
          dateIn(lines[j], today) ??
          (lines[j + 1] && j + 1 < end ? dateIn(lines[j + 1], today) : null);
      if (!close && /fecha/.test(norm[j]))
        close =
          dateIn(lines[j], today) ??
          (lines[j + 1] && j + 1 < end ? dateIn(lines[j + 1], today) : null);
      if (/fatura paga|pagamento recebido/.test(norm[j])) paid = true;
    }
    return { amount: amountNear(lines, norm, i), due, close, paid };
  });
}

/**
 * Qual fatura importa: a próxima a pagar (não paga, vencimento a partir de hoje, a mais próxima);
 * sem vencimento na tela, a primeira não paga (ex.: "Fatura atual" do Nubank).
 */
export function pickBlock(
  blocks: BillBlock[],
  today: string,
): BillBlock | null {
  const open = blocks.filter((b) => b.amount !== null && !b.paid);
  const ahead = open
    .filter((b) => b.due && b.due >= today)
    .sort((a, b) => (a.due! < b.due! ? -1 : 1));
  return ahead[0] ?? open.find((b) => !b.due) ?? open[0] ?? null;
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
  let billDue: string | null = null;
  let billCloseDate: string | null = null;
  let onlyPaid = false;
  const byLabel = (labels: string[]) => {
    for (const label of labels) {
      const i = norm.findIndex((l) => l.includes(label) && !/minimo/.test(l));
      if (i >= 0) {
        const a = amountNear(lines, norm, i);
        if (a !== null) return a;
      }
    }
    return null;
  };
  amountCents = byLabel(PDF_LABELS);
  if (amountCents === null) {
    const blocks = billBlocks(lines, norm, today);
    const best = pickBlock(blocks, today);
    if (best) {
      amountCents = best.amount;
      billDue = best.due;
      billCloseDate = best.close;
    } else if (blocks.some((b) => b.paid && b.amount !== null)) {
      onlyPaid = true;
    }
  }
  if (amountCents === null && !onlyPaid)
    amountCents = byLabel(TOTAL_LABELS.slice(5));

  let freeCents: number | null = null;
  const fi = norm.findIndex(
    (l) =>
      l.includes("limite disponivel") ||
      l.includes("disponivel para compras") ||
      l.includes("disponivel para uso"),
  );
  // Duas colunas: "Valor da fatura   Disponível" com os dois valores na linha de baixo (Santander).
  const two = norm.findIndex(
    (l, i) =>
      /fatura/.test(l) &&
      /\bdisponivel\b/.test(l) &&
      l.indexOf("fatura") < l.indexOf("disponivel") &&
      amountsIn(lines[i], "zero").length === 0,
  );
  const pair =
    two >= 0 && lines[two + 1] ? amountsIn(lines[two + 1], "zero") : [];
  if (fi >= 0) freeCents = amountNear(lines, norm, fi, "zero");
  else if (pair.length >= 2) freeCents = pair[1];
  else if (norm.some((l) => /utilizou todo (o )?seu limite/.test(l)))
    freeCents = 0; // o próprio banco diz que não sobrou limite
  else if (/fatura|limite/.test(norm.join(" "))) {
    // Tela do cartão: "R$ 198,90 disponível" (valor e palavra na mesma linha, sem "saldo").
    const k = norm.findIndex(
      (l, i) =>
        /\bdisponivel\b/.test(l) &&
        !/saldo/.test(l) &&
        amountsIn(lines[i], "zero").length > 0,
    );
    if (k >= 0) freeCents = amountsIn(lines[k], "zero")[0];
  }

  let dueDate: string | null = billDue;
  for (let i = 0; i < norm.length && !dueDate && !onlyPaid; i++) {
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
    billCloseDate,
    onlyPaid,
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
  ["Sicredi", /\bminha cooperativa\b/],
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
  mode: "pos" | "zero" | "signed" = "pos",
): number | null {
  const i = norm.findIndex(test);
  return i >= 0 ? amountNear(lines, norm, i, mode) : null;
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
  let closeDate: string | null = bill.billCloseDate ?? null;
  for (let i = 0; i < norm.length && !closeDate && !bill.onlyPaid; i++) {
    if (/fecha/.test(norm[i]))
      closeDate =
        dateIn(lines[i], today) ??
        (lines[i + 1] ? dateIn(lines[i + 1], today) : null);
  }
  const balanceCents =
    labeled(
      lines,
      norm,
      (l) => /saldo (disponivel|em conta|atual|final|total)/.test(l),
      "signed",
    ) ??
    (kind === "bank"
      ? labeled(
          lines,
          norm,
          (l) => /^saldo\b/.test(l) && !/anterior/.test(l),
          "signed",
        )
      : null);

  return { ...bill, kind, bank, limitCents, closeDate, balanceCents };
}
