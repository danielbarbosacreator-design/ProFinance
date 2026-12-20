import { describe, expect, it } from "vitest";
import { nextDue, readCardBill, readScreen } from "./card-bill";

const today = "2026-12-20";

describe("readCardBill (textos fictícios no formato dos bancos)", () => {
  it("print de app: fatura, vencimento por extenso e limite livre", () => {
    const text =
      "Fatura atual\nR$ 774,51\nFecha em 10 JAN\nVence em 17 JAN\nLimite disponível\nR$ 198,90";
    expect(readCardBill(text, today)).toMatchObject({
      amountCents: 77451,
      dueDate: "2027-01-17",
      freeCents: 19890,
    });
  });

  it("PDF: total da fatura com ano e pagamento mínimo ao lado", () => {
    const text =
      "Pagamento mínimo: R$ 185,18\nTotal da fatura: R$ 1.234,56\nVencimento: 15/01/2027";
    const r = readCardBill(text, today);
    expect(r.amountCents).toBe(123456);
    expect(r.dueDate).toBe("2027-01-15");
    expect(r.candidates).not.toContain(18518);
  });

  it("rótulo numa linha e valor na outra, data sem ano", () => {
    const r = readCardBill("Valor total\n982,38\nVencimento\n15/01", today);
    expect(r).toMatchObject({ amountCents: 98238, dueDate: "2027-01-15" });
  });

  it("vencimento recém-passado continua no mesmo ano", () => {
    expect(readCardBill("Vencimento 17/12", today).dueDate).toBe("2026-12-17");
  });

  it("sem rótulo claro: não chuta, oferece os valores para escolher", () => {
    const r = readCardBill(
      "Compras\nMercado 120,00\nPosto 80,50\nLimite 1.300,00",
      today,
    );
    expect(r.amountCents).toBeNull();
    expect(r.candidates).toEqual([12000, 8050]);
  });
});

describe("nextDue", () => {
  it("ainda neste mês ou no próximo, respeitando meses curtos", () => {
    expect(nextDue(17, "2026-12-10")).toBe("2026-12-17");
    expect(nextDue(17, "2026-12-20")).toBe("2027-01-17");
    expect(nextDue(31, "2027-02-01")).toBe("2027-02-28");
  });
});

describe("readScreen (print da tela do app, textos fictícios)", () => {
  it("cartão: fatura, fecha, vence, limite livre e total", () => {
    const text =
      "Cartão de crédito\nFatura atual\nR$ 774,51\nFecha em 10 JAN\nVence em 17 JAN\nLimite disponível de R$ 198,90\nLimite total R$ 1.300,00";
    expect(readScreen(text, today)).toMatchObject({
      kind: "credit",
      bank: null,
      amountCents: 77451,
      dueDate: "2027-01-17",
      closeDate: "2027-01-10",
      freeCents: 19890,
      limitCents: 130000,
    });
  });
  it("conta: banco e saldo", () => {
    const r = readScreen(
      "Sicredi\nConta corrente\nSaldo disponível\nR$ 217,42",
      today,
    );
    expect(r).toMatchObject({
      kind: "bank",
      bank: "Sicredi",
      balanceCents: 21742,
      amountCents: null,
    });
  });
  it("texto sem nada útil: tudo vazio", () => {
    expect(readScreen("Olá\nBem-vindo", today)).toMatchObject({
      kind: null,
      bank: null,
      amountCents: null,
      balanceCents: null,
    });
  });
});

// Texto como o OCR devolve as telas do app do Nubank (valores trocados).
describe("prints reais do app do Nubank", () => {
  const today = "2026-12-20";
  it("tela do cartão: fatura atual (valor acima do rótulo), livre e fechamento", () => {
    const r = readScreen(
      [
        "15:53 a 5G (17",
        "< Cartão de crédito Q O",
        "R$ 512,30",
        "Fatura atual - Fecha 10 Jan",
        "Próximas faturas - R$ 210,00",
        "Débito automático ativo",
        "Ajustar limite",
        "R$ 95,10 disponível >",
        "R$95",
        "Pagar fatura Acessar fatura Converter Cartões Nu:",
        "Acesse a área Vantagens Nu: seus",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "credit",
      bank: "Nubank",
      amountCents: 51230,
      freeCents: 9510,
      closeDate: "2027-01-10",
      dueDate: null,
    });
  });
  it("tela de ajuste de limite: total aprovado e livre, sem virar conta", () => {
    const r = readScreen(
      [
        "< Ajuste de limite",
        "R$ 2.000,00",
        "R$ 95,09 disponível para uso",
        "0 2.000,00",
        "0) Limite aprovado no cartão >",
        "R$ 2.000,00",
        "- R$0,00",
        "Nu Limite Garantido",
        "Para compras online, converter em saldo, boletos ou",
        "O) Limite para NuPay Conheça >",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "credit",
      bank: "Nubank",
      limitCents: 200000,
      freeCents: 9509,
      balanceCents: null,
    });
  });
  it("início do app: saldo em conta; outro banco conectado não troca o banco", () => {
    const r = readScreen(
      [
        "Confirme seus dados em poucos cliques",
        "Saldo em conta >",
        "R$ 321,00",
        "itaú - R$ 900,00",
        "Área Pix e Pagar Pegar Recarga de Caixin",
        "() Meus cartões",
        "Cartão >",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({ kind: "bank", bank: "Nubank", balanceCents: 32100 });
  });
});
