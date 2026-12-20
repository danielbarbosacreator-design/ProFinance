// Contas e cartões vindos do banco (Pluggy). Tudo calculado a partir dos registros reais.

export type BankAccount = {
  id: string;
  ownerId: string;
  institution: string;
  kind: "bank" | "credit";
  name: string;
  number: string | null;
  balanceCents: number | null;
  creditLimitCents: number | null;
  availableLimitCents: number | null;
  billCents: number | null;
  billDueDate: string | null;
  dataAt: string | null;
  updatedAt: string;
};

export type BankTx = {
  id: string;
  accountId: string;
  ownerId: string;
  occurredOn: string;
  description: string;
  amountCents: number;
  direction: "out" | "in";
};

export type CardView = BankAccount & {
  usedCents: number | null;
  usedPct: number | null;
  level: "ok" | "near" | "full" | "unknown";
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Tira os IDs das conexões de qualquer texto colado (um por linha, com vírgula ou junto com rótulos). */
export function parseItemIds(text: string): string[] {
  return [...new Set((text.match(UUID) ?? []).map((s) => s.toLowerCase()))];
}

export function isUuid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text.trim());
}

/** Uso do limite de um cartão. Sem limite informado pelo banco, fica "unknown" (não inventa). */
export function cardView(acc: BankAccount): CardView {
  const limit = acc.creditLimitCents;
  const free = acc.availableLimitCents;
  if (limit === null || free === null || limit <= 0) return { ...acc, usedCents: null, usedPct: null, level: "unknown" };
  const used = Math.max(limit - free, 0);
  const pct = Math.min(Math.round((used / limit) * 100), 100);
  const level = free <= 0 ? "full" : pct >= 80 ? "near" : "ok";
  return { ...acc, usedCents: used, usedPct: pct, level };
}

/** Os dois números do topo, separados: dinheiro em conta e limite livre (nunca somados). */
export function bankSummary(accounts: BankAccount[]) {
  const banks = accounts.filter((a) => a.kind === "bank");
  const cards = accounts.filter((a) => a.kind === "credit").map(cardView);
  const sum = (xs: (number | null)[]) => xs.reduce<number>((t, v) => t + (v ?? 0), 0);
  return {
    banks,
    cards,
    cashCents: sum(banks.map((b) => b.balanceCents)),
    freeLimitCents: sum(cards.map((c) => (c.availableLimitCents === null ? null : Math.max(c.availableLimitCents, 0)))),
    hasCash: banks.some((b) => b.balanceCents !== null),
    hasLimit: cards.some((c) => c.availableLimitCents !== null),
  };
}

/** Compras nos cartões dentro do mês (só saídas; pagamento de fatura e estorno não contam). */
export function cardPurchasesInMonth(txs: BankTx[], cardIds: Set<string>, month: string) {
  const ym = month.slice(0, 7);
  const list = txs.filter((t) => t.direction === "out" && cardIds.has(t.accountId) && t.occurredOn.slice(0, 7) === ym);
  return { count: list.length, cents: list.reduce((t, x) => t + x.amountCents, 0) };
}

/** Mensagem amigável para o último erro de sincronização. */
export function syncErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  if (code === "credenciais_invalidas") return "O Pluggy recusou o Client ID ou o Secret. Gere um novo no MeuPluggy e cole de novo.";
  if (code === "sem_conexoes") return "Nenhuma conexão encontrada. Cole os IDs das conexões (itemId) que aparecem no MeuPluggy.";
  if (code === "segredo_ausente") return "A chave não foi encontrada. Conecte de novo.";
  if (/ 404$/.test(code)) return "Uma das conexões não existe mais no MeuPluggy. Confira os IDs.";
  if (/ 40[13]$/.test(code)) return "O MeuPluggy não liberou uma das conexões. Confira se ela está marcada no Acesso via API.";
  return "O banco não respondeu agora. Tente atualizar daqui a pouco.";
}

/** Momento mais antigo em que um banco mandou os dados (o que a tela pode garantir). */
export function oldestDataAt(accounts: BankAccount[]): string | null {
  const ts = accounts.map((a) => a.dataAt).filter((d): d is string => !!d).sort();
  return ts[0] ?? null;
}
