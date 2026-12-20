import { describe, expect, it } from "vitest";
import { bankSummary, cardPurchasesInMonth, cardView, oldestDataAt, parseItemIds, syncErrorMessage, type BankAccount, type BankTx } from "./banks";

const base: BankAccount = {
  id: "a",
  ownerId: "u1",
  institution: "Nubank",
  kind: "credit",
  name: "Gold",
  number: null,
  balanceCents: null,
  creditLimitCents: 130000,
  availableLimitCents: 14879,
  billCents: 69963,
  billDueDate: "2026-12-17",
  dataAt: "2026-12-19T17:13:08Z",
  updatedAt: "2026-12-19T10:00:00Z",
};

describe("parseItemIds", () => {
  it("pega só UUIDs, sem repetir, de texto com rótulos", () => {
    const text = `Nubank: BE7B3459-f31c-43b4-8ff1-8e402889d2be\nSicredi 43777d9d-b796-4189-8f4d-2652450d6586, be7b3459-f31c-43b4-8ff1-8e402889d2be`;
    expect(parseItemIds(text)).toEqual(["be7b3459-f31c-43b4-8ff1-8e402889d2be", "43777d9d-b796-4189-8f4d-2652450d6586"]);
  });
  it("texto vazio dá lista vazia", () => {
    expect(parseItemIds("")).toEqual([]);
  });
});

describe("cardView", () => {
  it("calcula usado e marca perto do limite", () => {
    const c = cardView(base);
    expect(c.usedCents).toBe(115121);
    expect(c.usedPct).toBe(89);
    expect(c.level).toBe("near");
  });
  it("limite esgotado", () => {
    expect(cardView({ ...base, availableLimitCents: 0, creditLimitCents: 150000 }).level).toBe("full");
  });
  it("sem limite informado não inventa", () => {
    const c = cardView({ ...base, creditLimitCents: null });
    expect(c.level).toBe("unknown");
    expect(c.usedCents).toBeNull();
  });
});

describe("bankSummary", () => {
  it("separa dinheiro em conta e limite livre", () => {
    const s = bankSummary([
      base,
      { ...base, id: "b", institution: "Sicredi", availableLimitCents: 0, creditLimitCents: 150000 },
      { ...base, id: "c", kind: "bank", balanceCents: 1204, creditLimitCents: null, availableLimitCents: null },
      { ...base, id: "d", kind: "bank", balanceCents: 0, creditLimitCents: null, availableLimitCents: null },
    ]);
    expect(s.cashCents).toBe(1204);
    expect(s.freeLimitCents).toBe(14879);
    expect(s.cards).toHaveLength(2);
    expect(s.banks).toHaveLength(2);
  });
  it("limite negativo não reduz o total livre", () => {
    expect(bankSummary([{ ...base, availableLimitCents: -500 }]).freeLimitCents).toBe(0);
  });
});

describe("cardPurchasesInMonth", () => {
  const tx = (over: Partial<BankTx>): BankTx => ({
    id: Math.random().toString(),
    accountId: "a",
    ownerId: "u1",
    occurredOn: "2026-12-10",
    description: "Fruver",
    amountCents: 5000,
    direction: "out",
    ...over,
  });
  it("conta só saídas dos cartões no mês", () => {
    const r = cardPurchasesInMonth(
      [tx({}), tx({ amountCents: 2000 }), tx({ direction: "in" }), tx({ accountId: "conta" }), tx({ occurredOn: "2026-11-30" })],
      new Set(["a"]),
      "2026-12-01",
    );
    expect(r).toEqual({ count: 2, cents: 7000 });
  });
});

describe("syncErrorMessage", () => {
  it("traduz códigos conhecidos", () => {
    expect(syncErrorMessage("credenciais_invalidas")).toMatch(/Client ID/);
    expect(syncErrorMessage("pluggy /items/:id 404")).toMatch(/não existe/);
    expect(syncErrorMessage(null)).toBeNull();
  });
});

describe("oldestDataAt", () => {
  it("pega o dado mais velho e ignora vazios", () => {
    expect(oldestDataAt([{ ...base, dataAt: "2026-12-19T18:00:00Z" }, { ...base, dataAt: "2026-12-19T17:13:08Z" }, { ...base, dataAt: null }])).toBe("2026-12-19T17:13:08Z");
    expect(oldestDataAt([{ ...base, dataAt: null }])).toBeNull();
  });
});
