// Leitura do que a pessoa importa: texto (print/Notas), planilha e extrato.
// Tudo puro e testável. Nada é inventado: sem valor fica "a informar", sem data fica sem data.

import { parseBRL } from "../money";

export type Direction = "payable" | "receivable";

export type DraftItem = {
  /** chave estável da origem (completa no envio, com o mês quando não há data) */
  key: string;
  direction: Direction;
  description: string;
  amountCents: number | null;
  /** data completa vinda da origem (vencimento ou data do extrato) */
  date: string | null;
  /** só o dia ("dia 10"): o mês sai da tela de conferência */
  day: number | null;
  installment: { n: number; of: number } | null;
  /** texto original preservado */
  notes: string | null;
  /** extrato: data em que aconteceu (vira pagamento/recebimento nessa data) */
  paidOn: string | null;
  /** começa desmarcado (sem valor, linha estranha ou movimento entre contas) */
  off?: "sem_valor" | "interno" | "pago";
};

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const INTERNAL = /pagamento de fatura|pagamento fatura|pgto fatura|fatura do cart|aplica[cç][aã]o|resgate|\brdb\b|caixinha|dinheiro guardado|mesma titularidade|transfer[eê]ncia entre contas/i;

// ---------- valores ----------

/** Valor com sinal, aceitando "1.234,56", "-50.00", "(12,30)", "R$ 6500", "5 mil". */
export function parseSignedAmount(raw: string): number | null {
  let s = raw.replace(/R\$/gi, "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith("-") || s.startsWith("−")) {
    neg = true;
    s = s.slice(1).trim();
  } else if (s.endsWith("-")) {
    neg = true;
    s = s.slice(0, -1).trim();
  } else if (s.startsWith("+")) s = s.slice(1).trim();
  const mil = s.match(/^(\d+(?:[.,]\d+)?)\s*(mil|k)$/i);
  let cents: number | null;
  if (mil) {
    const base = parseBRL(mil[1].replace(".", ","));
    cents = base === null ? null : base * 1000;
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    // ponto decimal (OFX, CSV de banco): "50.00", "1234.5"
    cents = Math.round(Number(s) * 100);
  } else {
    cents = parseBRL(s);
  }
  if (cents === null || cents === 0) return null;
  return neg ? -cents : cents;
}

// ---------- datas ----------

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/** "05/12/2026", "5/12/26", "2026-12-05", "05/12" (ano mais próximo de hoje), Date. */
export function parseDate(v: unknown, today: string): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX 20261205...
  if (m && s.length >= 8 && !s.includes("/")) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (m) {
    const ty = +today.slice(0, 4);
    const options = [ty - 1, ty, ty + 1].map((y) => iso(y, +m![2], +m![1])).filter((d): d is string => !!d);
    const t = Date.parse(today);
    return options.sort((a, b) => Math.abs(Date.parse(a) - t) - Math.abs(Date.parse(b) - t))[0] ?? null;
  }
  return null;
}

// ---------- parcela ----------

export function parseInstallment(s: string): { n: number; of: number } | null {
  const m = s.match(/(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
  if (!m) return null;
  const n = +m[1];
  const of = +m[2];
  return of >= 2 && of <= 60 && n >= 1 && n <= of ? { n, of } : null;
}

// ---------- texto (print das Notas, texto colado) ----------

const MONTHS = "janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
/** Linha de data do print ("20 de dezembro de 2026 às 11:42"): não é item. */
const DATE_LINE = new RegExp(`\\b\\d{1,2} de (${MONTHS})\\b|\\b(${MONTHS}) de \\d{4}\\b`, "i");
/** Botões e títulos da tela do celular. */
const UI_LINE = /^\s*[<‹]|^\s*(notas|conclu[ií]do|editar|voltar|compartilhar|ok|cancelar|pesquisar|buscar)\s*$/i;
const IN_WORDS = /entrada|receb|receita|ganho|sal[aá]rio|faturamento/i;
const OUT_WORDS = /sa[ií]da|contas?\b|despesa|gasto|pagar|fixas?\b|boleto/i;
const AMOUNT_RE = /(?:R\$\s*)?([+\-−]?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|[+\-−]?\d+,\d{1,2}|[+\-−]?\d+(?:\.\d{1,2})?)(?:\s*(mil|k)\b)?/gi;

/**
 * Lê uma lista em texto, linha a linha: "Marketeria 6500", "Luz 238,03 dia 10", "Carro 1.250 3/12".
 * Linhas como "Entradas dez" ou "Contas:" viram o tipo das linhas seguintes.
 */
export function parseTextList(text: string, today: string): DraftItem[] {
  const items: DraftItem[] = [];
  let section: Direction = "payable";
  for (const original of text.split(/\r?\n/)) {
    let line = original.replace(/[•·▪●◦]/g, " ").replace(/\s+/g, " ").trim();
    if (!line || DATE_LINE.test(line) || UI_LINE.test(line)) continue;
    const letters = (line.match(/\p{L}/gu) ?? []).length;
    if (letters < 2) continue;
    line = line.replace(/\b\d{1,2}:\d{2}\b/g, " "); // horário do print

    let date: string | null = null;
    let day: number | null = null;
    let installment: { n: number; of: number } | null = null;

    const full = line.match(/\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b/);
    if (full) {
      date = parseDate(full[1], today);
      line = line.replace(full[0], " ");
    }
    const dia = line.match(/\b(?:dia|venc(?:e|imento)?\.?|vence)\s*(\d{1,2})\b/i);
    if (dia && +dia[1] >= 1 && +dia[1] <= 31) {
      day = +dia[1];
      line = line.replace(dia[0], " ");
    }
    const parc = line.match(/\b(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b(?!\s*\/)/i);
    if (parc) {
      const p = parseInstallment(`${parc[1]}/${parc[2]}`);
      if (p) {
        installment = p;
        line = line.replace(parc[0], " ");
      } else if (!date) {
        const d = parseDate(`${parc[1]}/${parc[2]}`, today);
        if (d) {
          date = d;
          line = line.replace(parc[0], " ");
        }
      }
    }

    const tokens = [...line.matchAll(AMOUNT_RE)].filter((m) => /\d/.test(m[1]));
    const last = tokens[tokens.length - 1];
    let amount: number | null = null;
    if (last) {
      amount = parseSignedAmount(`${last[1]}${last[2] ? ` ${last[2]}` : ""}`);
      line = line.slice(0, last.index) + " " + line.slice(last.index! + last[0].length);
    }

    const desc = line
      .replace(/R\$/gi, " ")
      .replace(/^[\s\-–—:=+*✓✅☑️]+|[\s\-–—:=*.,✓✅]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    // sem valor e com cara de título: muda o tipo das próximas linhas
    if (amount === null && !installment && !date && !day && (IN_WORDS.test(desc) || OUT_WORDS.test(desc) || original.trim().endsWith(":"))) {
      if (IN_WORDS.test(desc)) section = "receivable";
      else if (OUT_WORDS.test(desc)) section = "payable";
      continue;
    }
    if (!desc || (desc.match(/\p{L}/gu) ?? []).length < 2) continue;

    let direction = section;
    if (/^\s*\+/.test(original)) direction = "receivable";
    else if (/^\s*[-−]/.test(original) || (amount !== null && amount < 0)) direction = "payable";

    items.push({
      key: `imp:${normalize(desc).slice(0, 60)}:${direction}:${amount === null ? "x" : Math.abs(amount)}${installment ? `:${installment.n}-${installment.of}` : ""}`,
      direction,
      description: desc.slice(0, 120),
      amountCents: amount === null ? null : Math.abs(amount),
      date,
      day,
      installment,
      notes: original.trim().slice(0, 500),
      paidOn: null,
      off: amount === null ? "sem_valor" : undefined,
    });
  }
  return items;
}

// ---------- CSV ----------

/** CSV simples com aspas; separador , ; ou tab (o mais comum na primeira linha). */
export function parseCSV(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// ---------- planilha / extrato em tabela ----------

export type Cell = string | number | Date | boolean | null;

const H = {
  desc: /descri|hist[oó]rico|nome|^item|^conta$|lan[cç]amento|^title$|estabelecimento|t[ií]tulo|favorecido/i,
  value: /^valor|quantia|^amount$|^total$|pre[cç]o|valor \(r\$\)|^r\$$/i,
  in: /^(entrada|cr[eé]dito|receita|entradas)$/i,
  out: /^(sa[ií]da|d[eé]bito|despesa|sa[ií]das)$/i,
  date: /^data|vencimento|^venc|^date$|^dia$/i,
  type: /^tipo|natureza|^d\/c$|^c\/d$|entrada.?\/?.?sa[ií]da/i,
  inst: /parcela|^parc/i,
  notes: /^obs|observa|^nota|coment/i,
  id: /^(identificador|id|fitid|c[oó]digo da transa[cç][aã]o)$/i,
};

function text(c: Cell): string {
  if (c instanceof Date) return c.toISOString().slice(0, 10);
  return c === null || c === undefined ? "" : String(c).trim();
}

function cellAmount(c: Cell): number | null {
  if (typeof c === "number") return Number.isFinite(c) && c !== 0 ? Math.round(c * 100) : null;
  return parseSignedAmount(text(c));
}

type Cols = Partial<Record<keyof typeof H, number>>;

function findHeader(rows: Cell[][]): { at: number; cols: Cols } | null {
  for (let r = 0; r < Math.min(rows.length, 12); r++) {
    const cols: Cols = {};
    rows[r].forEach((c, i) => {
      const t = text(c);
      if (!t || t.length > 40) return;
      for (const k of Object.keys(H) as (keyof typeof H)[]) {
        if (cols[k] === undefined && H[k].test(t)) {
          cols[k] = i;
          break;
        }
      }
    });
    if (cols.desc !== undefined && (cols.value !== undefined || cols.in !== undefined || cols.out !== undefined)) return { at: r, cols };
  }
  return null;
}

/**
 * Tabela (Excel, Google Sheets em CSV, extrato CSV) → itens.
 * statement=true: é extrato (o que já aconteceu): cada linha vira paga/recebida na data dela.
 */
export function tableToItems(rows: Cell[][], opts: { statement: boolean; today: string; source?: string }): { items: DraftItem[]; error?: string } {
  if (!rows.length) return { items: [], error: "Arquivo vazio." };
  const header = findHeader(rows);
  if (!header) return { items: [], error: "Não achei as colunas. A primeira linha precisa ter os nomes, como Descrição e Valor." };
  const { at, cols } = header;
  const head = rows[at].map(text).map(normalize).join("|");
  // fatura de cartão em CSV (ex.: date,title,amount): compra vem positiva
  const cardBill = /\btitle\b/.test(head) && /\bamount\b/.test(head);
  const body = rows.slice(at + 1);
  const hasNegative = cols.value !== undefined && body.some((r) => (cellAmount(r[cols.value!]) ?? 0) < 0);
  const items: DraftItem[] = [];
  const seen = new Map<string, number>();

  for (const r of body) {
    const desc = text(r[cols.desc!]).replace(/\s+/g, " ");
    if (!desc || /^total\b|^saldo\b/i.test(desc)) continue;

    let signed: number | null = null;
    if (cols.value !== undefined) signed = cellAmount(r[cols.value]);
    if (signed === null && cols.in !== undefined) {
      const v = cellAmount(r[cols.in]);
      if (v !== null) signed = Math.abs(v);
    }
    if (signed === null && cols.out !== undefined) {
      const v = cellAmount(r[cols.out]);
      if (v !== null) signed = -Math.abs(v);
    }
    if (signed === null && opts.statement) continue;

    let direction: Direction = "payable";
    const type = cols.type !== undefined ? normalize(text(r[cols.type])) : "";
    if (type) direction = /entrada|receita|credito|recebi|^c$/.test(type) ? "receivable" : "payable";
    else if (cardBill) direction = (signed ?? 0) < 0 ? "receivable" : "payable";
    else if (opts.statement || hasNegative || cols.in !== undefined || cols.out !== undefined) direction = (signed ?? 0) > 0 ? "receivable" : "payable";

    const date = cols.date !== undefined ? parseDate(r[cols.date], opts.today) : null;
    const dayOnly = cols.date !== undefined && !date && /^\d{1,2}$/.test(text(r[cols.date])) ? +text(r[cols.date]) : null;
    const instText = cols.inst !== undefined ? text(r[cols.inst]) : "";
    const installment = parseInstallment(instText) ?? parseInstallment(desc.match(/\s(\d{1,2}\/\d{1,2})$/)?.[1] ?? "");
    const notes = cols.notes !== undefined ? text(r[cols.notes]) || null : null;
    const amount = signed === null ? null : Math.abs(signed);

    let key: string;
    const id = cols.id !== undefined ? text(r[cols.id]) : "";
    if (opts.statement && id) key = `csv:${(opts.source ?? "").slice(0, 30)}:${id}`.slice(0, 240);
    else {
      const base = opts.statement
        ? `ext:${date ?? "x"}:${signed ?? "x"}:${normalize(desc).slice(0, 60)}`
        : `imp:${normalize(desc).slice(0, 60)}:${direction}:${amount ?? "x"}${installment ? `:${installment.n}-${installment.of}` : ""}${date ? `:${date}` : ""}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      key = n > 1 ? `${base}#${n}` : base;
    }

    const internal = opts.statement && (INTERNAL.test(desc) || (cardBill && direction === "receivable"));
    items.push({
      key,
      direction,
      description: desc.slice(0, 120),
      amountCents: amount,
      date,
      day: dayOnly && dayOnly >= 1 && dayOnly <= 31 ? dayOnly : null,
      installment,
      notes: notes?.slice(0, 500) ?? (installment ? desc.slice(0, 500) : null),
      paidOn: opts.statement ? date : null,
      off: internal ? "interno" : amount === null ? "sem_valor" : undefined,
    });
  }
  if (!items.length) return { items, error: "Não encontrei linhas com descrição e valor." };
  return { items };
}

// ---------- OFX ----------

/** Extrato OFX (padrão dos bancos): cada STMTTRN vira um item já acontecido. */
export function parseOFX(raw: string, today: string): { items: DraftItem[]; error?: string } {
  const acct = raw.match(/<ACCTID>([^<\r\n]+)/i)?.[1]?.trim() ?? "conta";
  const blocks = raw.split(/<STMTTRN>/i).slice(1);
  const items: DraftItem[] = [];
  for (const b of blocks) {
    const tag = (t: string) => b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";
    const amount = parseSignedAmount(tag("TRNAMT"));
    const date = parseDate(tag("DTPOSTED"), today);
    const desc = (tag("MEMO") || tag("NAME") || "Movimentação").replace(/\s+/g, " ");
    const fitid = tag("FITID");
    if (amount === null || !date) continue;
    const direction: Direction = amount > 0 ? "receivable" : "payable";
    items.push({
      key: fitid ? `ofx:${acct.slice(0, 40)}:${fitid}`.slice(0, 240) : `ext:${date}:${amount}:${normalize(desc).slice(0, 60)}`,
      direction,
      description: desc.slice(0, 120),
      amountCents: Math.abs(amount),
      date,
      day: null,
      installment: parseInstallment(desc.match(/\s(\d{1,2}\/\d{1,2})$/)?.[1] ?? ""),
      notes: null,
      paidOn: date,
      off: INTERNAL.test(desc) ? "interno" : undefined,
    });
  }
  if (!items.length) return { items, error: "Não encontrei lançamentos nesse OFX." };
  return { items };
}

// ---------- mês de cada item ----------

function clampDay(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(Math.min(day, last))}`;
}

/** Mês de competência e vencimento de um item; sem data usa o mês escolhido na conferência. */
export function placeItem(item: DraftItem, chosenMonth: string): { referenceMonth: string; dueDate: string | null } {
  if (item.date) return { referenceMonth: `${item.date.slice(0, 7)}-01`, dueDate: item.date };
  const month = chosenMonth.slice(0, 7);
  return { referenceMonth: `${month}-01`, dueDate: item.day ? clampDay(month, item.day) : null };
}

/** Chave final: itens sem data levam o mês (a mesma linha em outro mês é outra conta). */
export function finalKey(item: DraftItem, referenceMonth: string): string {
  return (item.date || item.paidOn ? item.key : `${item.key}:${referenceMonth.slice(0, 7)}`).slice(0, 240);
}

// ---------- fala (voz → texto) ----------

const SAY_IN = /\b(recebi|receber|entrada|entrou|ganhei|sal[aá]rio|faturei|me pagou|pagou pra mim|pix recebido)\b/i;
const SAY_PAID = /\b(paguei|j[aá] paguei|foi paga|t[aá] paga|est[aá] paga|quitei)\b/i;
const SAY_FILLER =
  /\b(inclua|incluir|inclui|adicion[ae]r?|adicione|lan[cç]ar|lan[cç]a|lance|coloca(r)?|coloque|cadastr[ae]r?|registr[ae]r?|anota(r)?|anote|cria(r)?|crie|bota(r)?|bote|tem|uma|um|nova|novo|por favor)\b/gi;
const SAY_KIND = /\b(despesa|conta|gasto|entrada|recebi|receber|entrou|ganhei|faturei|paguei|quitei)\b/gi;
const EDGE_STOP = /^(de|do|da|dos|das|no|na|o|a|pra|para|com|e)\s+|\s+(de|do|da|no|na|em|pra|para|com|e)$/i;

/**
 * Frases faladas → itens. Uma conta ou entrada por frase:
 * "Inclua uma nova conta de luz de 238 reais dia 10." "Recebi 5 mil do Pro Creator."
 */
export function parseSpoken(text: string, today: string): DraftItem[] {
  const sentences = text
    .split(/[.;!?\n]+\s*|,\s+(?=\p{L})/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const items: DraftItem[] = [];
  for (const sentence of sentences) {
    const income = SAY_IN.test(sentence);
    const paid = SAY_PAID.test(sentence);
    const line = ` ${sentence} `
      .replace(/\b(?:parcela|presta[cç][aã]o)\s+(\d{1,2})\s+(?:de|do|\/)\s+(\d{1,2})\b/gi, " $1/$2 ")
      .replace(SAY_FILLER, " ")
      .replace(SAY_KIND, " ")
      .replace(/\b(reais|real|conto|contos)\b/gi, " ")
      .replace(/\s(de|do|da|no|na|em)\s+(?=(R\$\s*)?\d)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    for (const it of parseTextList(`${income ? "+ " : ""}${line}`, today)) {
      let desc = it.description;
      for (let i = 0; i < 3; i++) desc = desc.replace(EDGE_STOP, "").trim();
      if (!desc) continue;
      items.push({
        ...it,
        description: desc.charAt(0).toUpperCase() + desc.slice(1),
        notes: sentence.slice(0, 500),
        off: paid ? "pago" : it.off,
      });
    }
  }
  return items;
}
