import { describe, expect, it } from "vitest";
import { fromAi } from "./ai-read";

const T = "2026-12-20";

describe("leitura do print por IA", () => {
  it("fatura do Sicredi: fica a próxima a pagar, nunca a paga nem a de mais adiante", () => {
    const r = fromAi(
      {
        banco: "sicredi",
        saldo_conta: null,
        limite_disponivel: 0,
        limite_total: 1500,
        faturas: [
          {
            valor: 982.38,
            vencimento: "2026-12-15",
            fechamento: null,
            situacao: "paga",
          },
          {
            valor: 750,
            vencimento: "2027-01-15",
            fechamento: "2027-01-01",
            situacao: "futura",
          },
          {
            valor: 750,
            vencimento: "2027-02-15",
            fechamento: "2027-02-01",
            situacao: "futura",
          },
        ],
      },
      T,
    );
    expect(r).toMatchObject({
      kind: "credit",
      bank: "Sicredi",
      amountCents: 75000,
      dueDate: "2027-01-15",
      closeDate: "2027-01-01",
      freeCents: 0,
      limitCents: 150000,
      onlyPaid: false,
    });
  });
  it("início do app: só saldo, zero conta; outro banco não vira o banco", () => {
    const r = fromAi(
      {
        banco: "Nubank",
        saldo_conta: 0,
        limite_disponivel: null,
        limite_total: null,
        faturas: [],
      },
      T,
    );
    expect(r).toMatchObject({ kind: "bank", bank: "Nubank", balanceCents: 0 });
  });
  it("saldo negativo (cheque especial) é saldo negativo", () => {
    const r = fromAi(
      {
        banco: "Santander",
        saldo_conta: -5000,
        limite_disponivel: null,
        limite_total: null,
        faturas: [],
      },
      T,
    );
    expect(r).toMatchObject({
      kind: "bank",
      bank: "Santander",
      balanceCents: -500000,
    });
  });
  it("só fatura paga: nada a pagar", () => {
    const r = fromAi(
      {
        banco: null,
        saldo_conta: null,
        limite_disponivel: null,
        limite_total: null,
        faturas: [
          {
            valor: 900,
            vencimento: "2026-12-15",
            fechamento: null,
            situacao: "paga",
          },
        ],
      },
      T,
    );
    expect(r).toMatchObject({ amountCents: null, onlyPaid: true, bank: null });
  });
  it("descarta o que vier fora do formato: data inválida, valor negativo, data longe demais", () => {
    const r = fromAi(
      {
        banco: "  ",
        saldo_conta: null,
        limite_disponivel: "100",
        limite_total: -1300,
        faturas: [
          {
            valor: 774.54,
            vencimento: "17/01",
            fechamento: "2031-01-10",
            situacao: "aberta",
          },
        ],
      },
      T,
    );
    expect(r).toMatchObject({
      bank: null,
      balanceCents: null,
      freeCents: null,
      limitCents: null,
      amountCents: 77454,
      dueDate: null,
      closeDate: null,
    });
  });
  it("resposta fora do formato: null (o app lê no celular)", () => {
    expect(fromAi(null, T)).toBeNull();
    expect(fromAi("texto", T)).toBeNull();
  });
});
