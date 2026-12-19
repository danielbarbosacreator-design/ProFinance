import { describe, expect, it } from "vitest";
import { formatBRL, parseBRL } from "./money";

describe("parseBRL", () => {
  it.each([
    ["10", 1000],
    ["10,5", 1050],
    ["10,50", 1050],
    ["R$ 1.234,56", 123456],
    ["1234,56", 123456],
    ["1234.56", 123456],
    ["1.234", 123400],
    ["1.234.567,89", 123456789],
    ["12.5", 1250],
    ["0,01", 1],
  ])("%s -> %i centavos", (input, cents) => {
    expect(parseBRL(input)).toBe(cents);
  });

  it.each(["", "abc", "0", "0,00", "-10", "10,555", "1,234.56", "1.23.4", "10,,5"])(
    "rejeita %s",
    (input) => {
      expect(parseBRL(input)).toBeNull();
    },
  );
});

describe("formatBRL", () => {
  it("formata em reais", () => {
    expect(formatBRL(123456)).toBe("R$\u00a01.234,56");
    expect(formatBRL(-500)).toBe("-R$\u00a05,00");
  });
});
