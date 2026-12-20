import { describe, expect, it } from "vitest";
import {
  bankSummary,
  bestCardToday,
  billPayment,
  cardCycle,
  currentBill,
  cardPurchasesInMonth,
  cardTheme,
  cardView,
  installment,
  oldestDataAt,
  parseItemIds,
  purchaseCycle,
  withoutInstallment,
  syncErrorMessage,
  type BankAccount,
  type BankTx,
} from "./banks";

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
  brandColor: "#8a05be",
  cardBrand: "MASTERCARD",
  closeDay: 10,
  updatedAt: "2026-12-19T10:00:00Z",
};

describe("parseItemIds", () => {
  it("pega só UUIDs, sem repetir, de texto com rótulos", () => {
    const text = `Nubank: BE7B3459-f31c-43b4-8ff1-8e402889d2be\nSicredi 43777d9d-b796-4189-8f4d-2652450d6586, be7b3459-f31c-43b4-8ff1-8e402889d2be`;
    expect(parseItemIds(text)).toEqual([
      "be7b3459-f31c-43b4-8ff1-8e402889d2be",
      "43777d9d-b796-4189-8f4d-2652450d6586",
    ]);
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
    expect(
      cardView({ ...base, availableLimitCents: 0, creditLimitCents: 150000 })
        .level,
    ).toBe("full");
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
      {
        ...base,
        id: "b",
        institution: "Sicredi",
        availableLimitCents: 0,
        creditLimitCents: 150000,
      },
      {
        ...base,
        id: "c",
        kind: "bank",
        balanceCents: 1204,
        creditLimitCents: null,
        availableLimitCents: null,
      },
      {
        ...base,
        id: "d",
        kind: "bank",
        balanceCents: 0,
        creditLimitCents: null,
        availableLimitCents: null,
      },
    ]);
    expect(s.cashCents).toBe(1204);
    expect(s.freeLimitCents).toBe(14879);
    expect(s.cards).toHaveLength(2);
    expect(s.banks).toHaveLength(2);
  });
  it("limite negativo não reduz o total livre", () => {
    expect(
      bankSummary([{ ...base, availableLimitCents: -500 }]).freeLimitCents,
    ).toBe(0);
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
      [
        tx({}),
        tx({ amountCents: 2000 }),
        tx({ direction: "in" }),
        tx({ accountId: "conta" }),
        tx({ occurredOn: "2026-11-30" }),
      ],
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
    expect(
      oldestDataAt([
        { ...base, dataAt: "2026-12-19T18:00:00Z" },
        { ...base, dataAt: "2026-12-19T17:13:08Z" },
        { ...base, dataAt: null },
      ]),
    ).toBe("2026-12-19T17:13:08Z");
    expect(oldestDataAt([{ ...base, dataAt: null }])).toBeNull();
  });
});

describe("purchaseCycle", () => {
  it("depois do fechamento: cai na fatura do mês seguinte", () => {
    expect(purchaseCycle("2026-12-19", 10, 17)).toEqual({
      openedOn: "2026-12-10",
      closesOn: "2027-01-10",
      dueOn: "2027-01-17",
    });
  });
  it("antes do fechamento: cai na fatura deste mês", () => {
    expect(purchaseCycle("2026-12-05", 10, 17)).toEqual({
      openedOn: "2026-11-10",
      closesOn: "2026-12-10",
      dueOn: "2026-12-17",
    });
  });
  it("no dia do fechamento já vai para a próxima", () => {
    expect(purchaseCycle("2026-12-10", 10, 17).closesOn).toBe("2027-01-10");
  });
  it("vencimento antes do fechamento no mês vira o mês seguinte", () => {
    expect(purchaseCycle("2026-12-19", 25, 5)).toEqual({
      openedOn: "2026-11-25",
      closesOn: "2026-12-25",
      dueOn: "2027-01-05",
    });
  });
  it("dia 31 em mês curto usa o último dia", () => {
    expect(purchaseCycle("2027-02-10", 31, 8).closesOn).toBe("2027-02-28");
  });
});

describe("cardCycle e bestCardToday", () => {
  it("sem dia de fechamento não calcula", () => {
    expect(
      cardCycle({ closeDay: null, billDueDate: "2026-12-17" }, "2026-12-19"),
    ).toBeNull();
  });
  it("escolhe o que paga mais tarde e tem limite livre", () => {
    const nubank = { ...base, id: "n" };
    const sicredi = {
      ...base,
      id: "s",
      availableLimitCents: 0,
      closeDay: 8,
      billDueDate: "2026-12-15",
    };
    const outro = {
      ...base,
      id: "o",
      availableLimitCents: 5000,
      closeDay: 1,
      billDueDate: "2026-12-08",
    };
    const r = bestCardToday([nubank, sicredi, outro], "2026-12-19");
    expect(r?.card.id).toBe("n");
    expect(r?.cycle.dueOn).toBe("2027-01-17");
  });
});

describe("billPayment", () => {
  const tx = (over: Partial<BankTx>): BankTx => ({
    id: "t",
    accountId: "a",
    ownerId: "u1",
    occurredOn: "2026-12-18",
    description: "Pagamento",
    amountCents: 69963,
    direction: "in",
    ...over,
  });
  it("marca paga quando a entrada cobre a fatura", () => {
    expect(billPayment(base, [tx({})])).toEqual({ paidOn: "2026-12-18" });
  });
  it("soma pagamentos parciais", () => {
    expect(
      billPayment(base, [
        tx({ amountCents: 40000, occurredOn: "2026-12-12" }),
        tx({ amountCents: 29963 }),
      ]),
    ).toEqual({ paidOn: "2026-12-18" });
  });
  it("não afirma paga sem entrada suficiente, de outro cartão ou longe do vencimento", () => {
    expect(billPayment(base, [tx({ amountCents: 1000 })])).toBeNull();
    expect(billPayment(base, [tx({ accountId: "outro" })])).toBeNull();
    expect(billPayment(base, [tx({ occurredOn: "2026-10-01" })])).toBeNull();
  });
});

describe("installment", () => {
  it("lê parcela no fim da descrição", () => {
    expect(installment("Tintomax Comercio de T 3/3")).toEqual({ n: 3, of: 3 });
    expect(withoutInstallment("Infpay* Loja 2/2")).toBe("Infpay* Loja");
  });
  it("ignora o que não é parcela", () => {
    expect(installment("Shopee *Loja")).toBeNull();
    expect(installment("Compra 5/3")).toBeNull();
    expect(installment("Compra 1/1")).toBeNull();
  });
});

describe("cardTheme", () => {
  it("usa a cor do banco e texto claro em cor escura", () => {
    const t = cardTheme("#8a05be");
    expect(t.background).toContain("#8a05be");
    expect(t.ink).toBe("#ffffff");
  });
  it("cor clara pede texto escuro; sem cor fica grafite", () => {
    expect(cardTheme("#f5e663").ink).toBe("#0b0b0c");
    expect(cardTheme(null).background).toContain("#34343a");
  });
});

describe("currentBill", () => {
  const out = (over: Partial<BankTx>): BankTx => ({
    id: "x",
    accountId: "a",
    ownerId: "u1",
    occurredOn: "2026-12-10",
    description: "Loja",
    amountCents: 1000,
    direction: "out",
    ...over,
  });
  it("com fechamento: soma as compras do ciclo aberto (sem pagamentos nem parcelas futuras)", () => {
    const cycle = purchaseCycle("2026-12-19", 10, 17);
    const r = currentBill(
      base,
      [
        out({}),
        out({ occurredOn: "2026-12-18", amountCents: 5999 }),
        out({ occurredOn: "2026-12-09" }),
        out({ direction: "in", amountCents: 69963 }),
        out({ accountId: "outro" }),
        out({
          occurredOn: "2027-01-19",
          amountCents: 8330,
          description: "Manua Boutique 2/3",
        }),
      ],
      cycle,
    );
    expect(r).toEqual({ cents: 6999, fromPurchases: true });
  });
  it("sem fechamento: usa o saldo que o banco manda", () => {
    expect(currentBill({ ...base, balanceCents: 65121 }, [], null)).toEqual({
      cents: 65121,
      fromPurchases: false,
    });
  });
});
