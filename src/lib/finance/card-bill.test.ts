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
    expect(r).toMatchObject({
      kind: "bank",
      bank: "Nubank",
      balanceCents: 32100,
    });
  });
});

// Texto como o OCR devolve as telas do app do Sicredi (valores trocados).
describe("prints reais do app do Sicredi", () => {
  const today = "2026-12-20";
  it("início: saldo atual zerado conta como saldo, e a cooperativa identifica o banco", () => {
    const r = readScreen(
      [
        "(My Minha cooperativa >",
        "Saldo atual",
        "R$ 0,00",
        "Detalhar saldo",
        "Extrato Pagar Pix Crédito Central de",
        "Cartões",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({ kind: "bank", bank: "Sicredi", balanceCents: 0 });
  });
  it("cartões: limite disponível zerado e limite total definido", () => {
    const r = readScreen(
      [
        "Mastercard Internacional",
        "ne Sicredi » Final 0000",
        "Crédito e débito",
        "Limite disponível para uso",
        "R$ 0,00",
        "Limite total definido RS 2.000,00",
        "Fatura fechada",
        "3) G) Cartão desbloqueado",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "credit",
      bank: "Sicredi",
      freeCents: 0,
      limitCents: 200000,
      amountCents: null,
    });
  });
  it("gestão do limite: 'utilizou todo seu limite' é limite livre zero", () => {
    const r = readScreen(
      [
        "— Gestão do limite",
        "Limite total selecionado",
        "R$ 2.000,00 4",
        "RS 1,00 RS 2.000,00",
        "Você utilizou todo seu limite.",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "credit",
      freeCents: 0,
      limitCents: 200000,
    });
  });
  it("fatura fechada já paga: não vira conta a pagar", () => {
    const r = readScreen(
      [
        "— Faturas",
        "Out 26 Nov26 Dez 26 Jan27 Fev 27",
        "Fatura fechada",
        "R$900,00",
        "Vencimento: 15 de dez.",
        "Pagamento mínimo: RS 135,00",
        "Pagamento recebido RS 900,00",
        "R$ 52,44 08 de nov.",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      amountCents: null,
      dueDate: null,
      onlyPaid: true,
    });
  });
  it("próxima fatura: valor, vencimento e fechamento", () => {
    const r = readScreen(
      [
        "— Faturas",
        "Nov 26 Dez26  JanZ27  Fev27",
        "Próxima fatura",
        "R$ 640,00",
        "Vencimento: 15 de jan.",
        "Fechamento: 01 de jan.",
        "(4) PAGAMENTO DE FATURA",
        "- R$ 900,00 14 de dez.",
        "R$ 83,98 (02/03) 07 de nov.",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "credit",
      amountCents: 64000,
      dueDate: "2027-01-15",
      closeDate: "2027-01-01",
      onlyPaid: false,
    });
  });
});

// Texto como o OCR devolve as telas do app do Santander (valores trocados).
describe("prints reais do app do Santander", () => {
  const today = "2026-12-20";
  it("início: saldo negativo; 'Saldo + limite' não é o saldo", () => {
    const r = readScreen(
      [
        "Santander Outros Bancos",
        "Saldo Total O)",
        "-R$ 3.000,00",
        "Saldo + limite R$ 0,00",
        "Minhas contas",
        "Total -R$ 3.000,00",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "bank",
      bank: "Santander",
      balanceCents: -300000,
    });
  });
  it("cartão: valor da fatura e disponível em duas colunas, vencimento com 'melhor data' ao lado", () => {
    const r = readScreen(
      [
        "Santander Outros Bancos",
        "Meus cartões",
        "FATURA FECHADA |",
        "Crédito ...0000 | Titular",
        "SANTANDER ELITE VISA >",
        "Vence: 20/12/2026 / Melhor data: 14/01/2027",
        "Valor da fatura Disponível",
        "R$ 4.100,00 R$ 0,00 |",
      ].join("\n"),
      today,
    );
    expect(r).toMatchObject({
      kind: "credit",
      bank: "Santander",
      amountCents: 410000,
      dueDate: "2026-12-20",
      freeCents: 0,
      closeDate: null,
    });
  });
  it("traço que separa texto e valor não vira negativo", () => {
    const r = readScreen(
      ["Saldo em conta", "Conta corrente - R$ 326,56"].join("\n"),
      today,
    );
    expect(r.balanceCents).toBe(32656);
  });
});
