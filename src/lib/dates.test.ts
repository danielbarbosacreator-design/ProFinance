import { describe, expect, it } from "vitest";
import { monthRange, todayISO } from "./dates";

describe("monthRange", () => {
  it("fevereiro bissexto", () => {
    expect(monthRange("2028-02-10")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });
  it("dezembro", () => {
    expect(monthRange("2026-12-18")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });
});

describe("todayISO", () => {
  it("usa o fuso de São Paulo (01:30 UTC ainda é o dia anterior)", () => {
    expect(todayISO(new Date("2026-12-19T01:30:00Z"))).toBe("2026-12-18");
  });
});
