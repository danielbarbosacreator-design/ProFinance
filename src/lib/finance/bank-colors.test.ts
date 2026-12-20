import { describe, expect, it } from "vitest";
import { bankColor, billBank, sameBank } from "./bank-colors";

describe("bankColor e billBank", () => {
  it("cor pelo nome do banco, com ou sem acento", () => {
    expect(bankColor("Nubank")).toBe("#8a0fbe");
    expect(bankColor("Itaú")).toBe("#ec7000");
    expect(bankColor("Santander Empresas")).toBe("#cc0000");
    expect(bankColor("Banco Desconhecido")).toBeNull();
  });
  it("banco da fatura pelo campo ou pelo nome que já existe", () => {
    expect(billBank({ description: "Qualquer", cardBank: "Sicredi" })).toBe(
      "Sicredi",
    );
    expect(billBank({ description: "F01 Nubank", cardBank: null })).toBe(
      "Nubank",
    );
    expect(billBank({ description: "F06 Itaú Amor", cardBank: null })).toBe(
      "Itaú Amor",
    );
    expect(
      bankColor(billBank({ description: "F06 Itaú Amor", cardBank: null })),
    ).toBe("#ec7000");
    expect(billBank({ description: "Nubank | Daniel", cardBank: null })).toBe(
      "Nubank | Daniel",
    );
    expect(billBank({ description: "Aluguel", cardBank: null })).toBeNull();
  });
});

describe("sameBank", () => {
  it("o resto do nome (dono) não atrapalha; acento e caixa também não", () => {
    expect(sameBank("Nubank", "Nubank Amor")).toBe(true);
    expect(sameBank("itau", "Itaú")).toBe(true);
    expect(sameBank("Inter", "Itaú")).toBe(false);
    expect(sameBank("Nubank", null)).toBe(false);
  });
});
