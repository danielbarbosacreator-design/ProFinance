import { describe, expect, it } from "vitest";
import { awaitingCardBills } from "./awaiting";
import type { BankAccount } from "./banks";

const card = (p: Partial<BankAccount>): BankAccount =>
  ({
    id: "c1",
    ownerId: "d",
    institution: "Nubank",
    kind: "credit",
    name: "Nubank",
    number: null,
    balanceCents: null,
    creditLimitCents: 130000,
    availableLimitCents: 19890,
    billCents: 77454,
    billDueDate: "2027-01-17",
    dataAt: null,
    brandColor: null,
    cardBrand: null,
    closeDay: 10,
    dueDay: 17,
    environmentId: null,
    limitAt: null,
    showBalance: true,
    updatedAt: "",
    ...p,
  }) as BankAccount;

const bill = (
  description: string,
  cardBank: string | null,
  cardOwner: string | null = null,
) => ({
  direction: "payable" as const,
  status: "open" as const,
  description,
  cardBank,
  cardOwner,
});

describe("cartão aguardando fatura", () => {
  const T = "2026-12-20";
  it("cartão sem fatura no mês: aguardando, com vencimento do dia salvo e última fatura só como referência", () => {
    expect(awaitingCardBills([card({})], [], "2027-02-01", T)).toEqual([
      { cardId: "c1", bank: "Nubank", dueDate: "2027-02-17", lastCents: 77454 },
    ]);
  });
  it("já tem fatura do banco no mês (pelo banco salvo ou pelo nome 'F01 Sicredi'): não aparece", () => {
    expect(
      awaitingCardBills(
        [card({})],
        [bill("Fatura Nubank · Daniel", "Nubank", "d")],
        "2027-01-01",
        T,
      ),
    ).toEqual([]);
    expect(
      awaitingCardBills(
        [card({ id: "s", institution: "Sicredi" })],
        [bill("F01 Sicredi Amor", null)],
        "2026-12-01",
        T,
      ),
    ).toEqual([]);
  });
  it("fatura de outra pessoa do mesmo banco não esconde o cartão", () => {
    const r = awaitingCardBills(
      [card({})],
      [bill("Fatura Nubank · Adriele", "Nubank", "a")],
      "2027-02-01",
      T,
    );
    expect(r).toHaveLength(1);
  });
  it("meses passados ficam como estão; sem dia de vencimento, sem data", () => {
    expect(awaitingCardBills([card({})], [], "2026-11-01", T)).toEqual([]);
    expect(
      awaitingCardBills([card({ dueDay: null })], [], "2027-02-01", T)[0]
        .dueDate,
    ).toBeNull();
  });
  it("não aguarda mês antes ou igual ao da última fatura informada no cartão", () => {
    // Nubank com fatura de janeiro informada: dezembro e janeiro não aguardam; fevereiro aguarda.
    expect(awaitingCardBills([card({})], [], "2026-12-01", T)).toEqual([]);
    expect(awaitingCardBills([card({})], [], "2027-01-01", T)).toEqual([]);
    expect(awaitingCardBills([card({})], [], "2027-02-01", T)).toHaveLength(1);
  });
  it("no mês atual, vencimento que já passou não aguarda", () => {
    const sem = { billDueDate: null, billCents: null };
    expect(
      awaitingCardBills([card({ ...sem, dueDay: 15 })], [], "2026-12-01", T),
    ).toEqual([]);
    expect(
      awaitingCardBills([card({ ...sem, dueDay: 28 })], [], "2026-12-01", T),
    ).toHaveLength(1);
  });
  it("vencimento no fim do mês curto", () => {
    expect(
      awaitingCardBills([card({ dueDay: 31 })], [], "2027-02-01", T)[0].dueDate,
    ).toBe("2027-02-28");
  });
});
