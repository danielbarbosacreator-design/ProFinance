import { describe, expect, it } from "vitest";
import type { Bill, BusinessEntry } from "./calc";
import { monthSummary } from "./overview";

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
const entry = (type: BusinessEntry["type"], amountCents: number): BusinessEntry => ({
  id: Math.random().toString(36),
  environmentId: "loja",
  entryDate: "2026-12-19",
  type,
  source: null,
  isRecurring: false,
  amountCents,
  notes: null,
});

describe("monthSummary (dados fictícios)", () => {
  const s = monthSummary(
    [
      bill({ direction: "receivable", amountCents: 500000 }), // previsto
      bill({ direction: "receivable", amountCents: 100000, status: "paid" }), // recebido
      bill({ amountCents: 300000, status: "paid" }), // pago sem registro
      bill({ amountCents: 200000, paidCents: 50000 }), // parcial
      bill({ amountCents: null }), // a informar
      bill({ amountCents: 999, status: "canceled" }),
    ],
    [entry("revenue", 80000), entry("ad_spend", 20000), entry("withdrawal", 10000)],
  );

  it("entra = a receber do mês + faturamento", () => {
    expect(s.inTotal).toBe(500000 + 100000 + 80000);
    expect(s.inDone).toBe(100000 + 80000);
  });

  it("sai = a pagar do mês + custos do negócio (retirada não é custo)", () => {
    expect(s.outTotal).toBe(300000 + 200000 + 20000);
    expect(s.outDone).toBe(300000 + 50000 + 20000);
  });

  it("resultado e contas sem valor", () => {
    expect(s.result).toBe(680000 - 520000);
    expect(s.unknownOut).toBe(1);
    expect(s.unknownIn).toBe(0);
  });
});
