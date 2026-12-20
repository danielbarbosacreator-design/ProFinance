import { describe, expect, it } from "vitest";
import { mergeReads, type PrintRead } from "./print-merge";

const read = (p: Partial<PrintRead>): PrintRead => ({
  kind: "credit",
  bank: "",
  amount: "",
  due: "",
  limit: "",
  free: "",
  closeDay: "",
  balance: "",
  note: { ok: true, text: "Li o print." },
  ...p,
});

describe("vários prints de uma vez", () => {
  it("fatura num print e limite em outro do mesmo cartão viram uma conferência", () => {
    const r = mergeReads([
      read({ bank: "Nubank", amount: "774,54", due: "2026-12-20" }),
      read({ bank: "Nubank", free: "198,90", limit: "1.300,00" }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      amount: "774,54",
      due: "2026-12-20",
      free: "198,90",
      limit: "1.300,00",
    });
    expect(r[0].note.text).toContain("Juntei 2 prints do Nubank");
  });
  it("não troca valor já lido pelo do print seguinte", () => {
    const r = mergeReads([
      read({ bank: "Nubank", amount: "774,54" }),
      read({ bank: "Nubank", amount: "100,00" }),
    ]);
    expect(r[0].amount).toBe("774,54");
  });
  it("conta e cartão do mesmo banco ficam separados", () => {
    const r = mergeReads([
      read({ bank: "Nubank", amount: "774,54" }),
      read({ kind: "bank", bank: "Nubank", balance: "1.000,00" }),
    ]);
    expect(r).toHaveLength(2);
  });
  it("bancos diferentes e prints sem banco não se juntam", () => {
    const r = mergeReads([
      read({ bank: "Nubank" }),
      read({ bank: "Sicredi" }),
      read({}),
      read({}),
    ]);
    expect(r).toHaveLength(4);
  });
});
