import { describe, expect, it } from "vitest";
import {
  type Bill,
  type BusinessEntry,
  daysInclusive,
  isCardBill,
  environmentBalance,
  futureInstallments,
  goalProgress,
  payoffPlan,
  remainingCents,
  summarizeBills,
  summarizeBusiness,
} from "./calc";

// Dados fictícios
const bill = (over: Partial<Bill>): Bill => ({
  id: Math.random().toString(36),
  environmentId: "casa",
  direction: "payable",
  description: "Conta",
  category: null,
  categoryId: null,
  amountCents: 10000,
  referenceMonth: "2026-12-01",
  dueDate: "2026-12-10",
  status: "open",
  installmentNumber: null,
  installmentTotal: null,
  notes: null,
  paidCents: 0,
  ...over,
});

const entry = (over: Partial<BusinessEntry>): BusinessEntry => ({
  id: Math.random().toString(36),
  environmentId: "loja",
  entryDate: "2026-12-19",
  type: "revenue",
  source: null,
  isRecurring: false,
  amountCents: 10000,
  notes: null,
  ...over,
});

describe("contas", () => {
  const bills = [
    bill({ amountCents: 10000, status: "paid" }), // paga sem registro de pagamento
    bill({ amountCents: null, status: "paid" }), // paga, valor a informar
    bill({ amountCents: 20000, paidCents: 5000 }), // parcial
    bill({ amountCents: null, dueDate: "2026-12-01" }), // a informar e vencida
    bill({ amountCents: 3000, dueDate: "2026-12-20", status: "renegotiating" }),
    bill({ amountCents: 999, status: "canceled" }),
    bill({
      direction: "receivable",
      amountCents: 650000,
      dueDate: "2026-12-01",
    }),
  ];
  const s = summarizeBills(bills, "payable", "2026-12-18");

  it("conta pagas, pendentes e ignora canceladas", () => {
    expect(s.count).toBe(5);
    expect(s.paidCount).toBe(2);
    expect(s.pendingCount).toBe(3);
  });

  it("não soma valores a informar", () => {
    expect(s.knownTotalCents).toBe(10000 + 20000 + 3000);
    expect(s.unknownCount).toBe(1);
    expect(s.remainingKnownCents).toBe(15000 + 3000);
  });

  it("pagamento parcial e vencidas", () => {
    expect(s.settledCents).toBe(10000 + 5000);
    expect(s.overdueCount).toBe(2);
    expect(s.overdueKnownCents).toBe(15000);
    expect(s.overdueUnknownCount).toBe(1);
  });

  it("receita prevista não conta como recebida", () => {
    const r = summarizeBills(bills, "receivable", "2026-12-18");
    expect(r.settledCents).toBe(0);
    expect(r.remainingKnownCents).toBe(650000);
  });

  it("restante de conta a informar é null", () => {
    expect(remainingCents(bill({ amountCents: null }))).toBeNull();
  });
});

describe("negócio", () => {
  it("lucro líquido não desconta retirada", () => {
    const s = summarizeBusiness([
      entry({ amountCents: 100000 }),
      entry({ amountCents: 20000, isRecurring: true }),
      entry({ type: "ad_spend", amountCents: 30000 }),
      entry({ type: "platform_fee", amountCents: 5000 }),
      entry({ type: "operating_cost", amountCents: 1000 }),
      entry({ type: "withdrawal", amountCents: 50000 }),
    ]);
    expect(s.revenueCents).toBe(120000);
    expect(s.recurringRevenueCents).toBe(20000);
    expect(s.netProfitCents).toBe(84000);
    expect(s.withdrawalsCents).toBe(50000);
  });
});

describe("saldo disponível", () => {
  const casa = {
    id: "casa",
    name: "Casa",
    kind: "personal" as const,
    openingBalanceCents: 100000,
    openingBalanceOn: "2026-12-18",
  };
  const loja = {
    id: "loja",
    name: "Loja",
    kind: "business" as const,
    openingBalanceCents: 0,
    openingBalanceOn: "2026-12-18",
  };
  const payments = [
    {
      billId: "x",
      environmentId: "casa",
      direction: "payable" as const,
      amountCents: 30000,
      paidOn: "2026-12-18",
    },
    {
      billId: "y",
      environmentId: "casa",
      direction: "payable" as const,
      amountCents: 99999,
      paidOn: "2026-12-17",
    }, // antes do saldo
  ];
  const entries = [
    entry({ amountCents: 50000 }),
    entry({ type: "withdrawal", amountCents: 20000 }),
  ];

  it("retirada sai do negócio e entra no pessoal", () => {
    expect(environmentBalance(casa, payments, entries, "casa")).toBe(
      100000 - 30000 + 20000,
    );
    expect(environmentBalance(loja, payments, entries, "casa")).toBe(
      50000 - 20000,
    );
  });

  it("sem saldo informado não inventa", () => {
    expect(
      environmentBalance(
        { ...casa, openingBalanceCents: null, openingBalanceOn: null },
        payments,
        entries,
        "casa",
      ),
    ).toBeNull();
  });
});

describe("metas e projeção", () => {
  it("dias do período contando as pontas", () => {
    expect(daysInclusive("2026-12-19", "2026-12-31")).toBe(13);
    expect(daysInclusive("2026-12-31", "2026-12-19")).toBe(0);
  });

  it("lucro necessário por dia e cenários", () => {
    const p = payoffPlan(
      700000,
      "2026-12-19",
      "2026-12-31",
      [30000, 56000, 100000],
    );
    expect(p.daysLeft).toBe(13);
    expect(p.requiredDailyCents).toBe(53847); // 7000/13 arredondado para cima
    expect(p.scenarios[0]).toMatchObject({
      coversDebt: false,
      differenceCents: 390000 - 700000,
      payoffDate: null,
    });
    expect(p.scenarios[1]).toMatchObject({
      coversDebt: true,
      payoffDate: "2026-12-31",
    });
    expect(p.scenarios[2]).toMatchObject({
      coversDebt: true,
      payoffDate: "2026-12-25",
    });
  });

  it("progresso da meta só conta dias já passados", () => {
    const goal = {
      id: "g",
      environmentId: null,
      startsOn: "2026-12-19",
      endsOn: "2026-12-31",
      dailyMinCents: 56000,
      dailyIdealCents: 100000,
      objective: null,
    };
    const g = goalProgress(
      goal,
      [
        entry({ entryDate: "2026-12-19", amountCents: 60000 }),
        entry({ entryDate: "2026-12-20", amountCents: 100000 }),
      ],
      "2026-12-20",
    );
    expect(g.daysElapsed).toBe(2);
    expect(g.daysHitMin).toBe(2);
    expect(g.days[1].hitIdeal).toBe(true);
    expect(g.daysLeft).toBe(12);
    expect(goalProgress(goal, [], "2026-12-18").daysLeft).toBe(13);
  });

  it("parcelas futuras estimadas", () => {
    const f = futureInstallments([
      bill({ amountCents: 4140, installmentNumber: 10, installmentTotal: 12 }),
    ]);
    expect(f.map((x) => [x.dueMonth, x.label])).toEqual([
      ["2027-01-01", "11/12"],
      ["2027-02-01", "12/12"],
    ]);
  });
});

describe("isCardBill", () => {
  const b = (
    description: string,
    cardBank: string | null = null,
    direction: "payable" | "receivable" = "payable",
  ) => ({ description, cardBank, direction });
  it("fatura marcada ou nos nomes que já existem", () => {
    expect(isCardBill(b("Qualquer", "Nubank"))).toBe(true);
    expect(isCardBill(b("F01 Nubank"))).toBe(true);
    expect(isCardBill(b("F06 Itaú Amor"))).toBe(true);
    expect(isCardBill(b("Fatura Sicredi · Adriele"))).toBe(true);
  });
  it("o resto não é fatura", () => {
    expect(isCardBill(b("Financiamento"))).toBe(false);
    expect(isCardBill(b("Farmácia"))).toBe(false);
    expect(isCardBill(b("Fatura Nubank", null, "receivable"))).toBe(false);
  });
});
