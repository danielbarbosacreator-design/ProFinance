import { describe, expect, it } from "vitest";
import { fillDue, mergeReads, type PrintRead } from "./print-merge";

const T = "2026-12-20";
const read = (p: Partial<PrintRead>): PrintRead => ({
  kind: "credit",
  bank: "",
  amount: "",
  due: "",
  limit: "",
  free: "",
  closeDay: "",
  closeOn: "",
  balance: "",
  note: { ok: true, text: "Li o print." },
  ...p,
});

describe("vários prints de uma vez", () => {
  it("fatura num print e limite em outro do mesmo cartão viram uma conferência", () => {
    const r = mergeReads(
      [
        read({ bank: "Nubank", amount: "774,54", due: "2026-12-20" }),
        read({ bank: "Nubank", free: "198,90", limit: "1.300,00" }),
      ],
      T,
    );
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
    const r = mergeReads(
      [
        read({ bank: "Nubank", amount: "774,54" }),
        read({ bank: "Nubank", amount: "100,00" }),
      ],
      T,
    );
    expect(r[0].amount).toBe("774,54");
  });
  it("cartão, limite e conta do mesmo banco viram uma conferência só", () => {
    const r = mergeReads(
      [
        read({
          bank: "Nubank",
          amount: "774,54",
          free: "198,90",
          closeOn: "2027-01-10",
        }),
        read({ bank: "Nubank", limit: "1.300,00", free: "198,89" }),
        read({ kind: "bank", bank: "Nubank", balance: "214,43" }),
      ],
      T,
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      kind: "both",
      amount: "774,54",
      free: "198,90",
      limit: "1.300,00",
      balance: "214,43",
      closeOn: "2027-01-10",
    });
    expect(r[0].note.text).toContain("Juntei 3 prints do Nubank");
  });
  it("bancos diferentes e prints sem banco não se juntam", () => {
    const r = mergeReads(
      [read({ bank: "Nubank" }), read({ bank: "Sicredi" }), read({}), read({})],
      T,
    );
    expect(r).toHaveLength(4);
  });
});

describe("vencimento que não aparece no print", () => {
  it("Nubank: vence 7 dias depois do fechamento lido, mesmo sem cartão salvo", () => {
    const r = fillDue(
      read({ bank: "Nubank", amount: "774,54", closeOn: "2027-01-10" }),
      null,
      "2026-12-20",
    );
    expect(r.due).toBe("2027-01-17");
    expect(r.note.text).toContain("7 dias depois de fechar, 17/01");
  });
  it("usa o dia guardado no cartão, depois do fechamento lido", () => {
    const r = fillDue(
      read({ amount: "774,54", closeOn: "2027-01-10" }),
      17,
      "2026-12-20",
    );
    expect(r.due).toBe("2027-01-17");
    expect(r.note.text).toContain("usei o dia 17");
  });
  it("sem dia guardado, não inventa: pede para informar", () => {
    const r = fillDue(
      read({ amount: "774,54", closeOn: "2027-01-10" }),
      null,
      "2026-12-20",
    );
    expect(r.due).toBe("");
    expect(r.note.ok).toBe(false);
  });
  it("não mexe quando o print já trouxe o vencimento ou é só conta", () => {
    expect(
      fillDue(read({ amount: "1,00", due: "2027-01-05" }), 17, "2026-12-20")
        .due,
    ).toBe("2027-01-05");
    expect(
      fillDue(read({ kind: "bank", balance: "1,00" }), 17, "2026-12-20").due,
    ).toBe("");
  });
});

describe("prints do Sicredi (fatura e limite sem o nome do banco)", () => {
  it("vão para o banco lido nos outros e fica a próxima fatura a pagar", () => {
    const r = mergeReads(
      [
        read({ kind: "bank", bank: "Sicredi", balance: "0,00" }),
        read({ bank: "Sicredi", free: "0,00", limit: "1.500,00" }),
        read({ free: "0,00", limit: "1.500,00" }),
        read({ note: { ok: false, text: "paga" } }),
        read({
          amount: "750,00",
          due: "2027-01-15",
          closeOn: "2027-01-01",
          closeDay: "1",
        }),
        read({
          amount: "750,00",
          due: "2027-02-15",
          closeOn: "2027-02-01",
          closeDay: "1",
        }),
      ],
      T,
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      kind: "both",
      bank: "Sicredi",
      balance: "0,00",
      free: "0,00",
      limit: "1.500,00",
      amount: "750,00",
      due: "2027-01-15",
      closeOn: "2027-01-01",
    });
    expect(r[0].note.text).toContain("Juntei 6 prints do Sicredi");
  });
  it("fatura já vencida perde para a próxima, mesmo vindo antes", () => {
    const r = mergeReads(
      [
        read({ bank: "Sicredi", amount: "982,38", due: "2026-12-15" }),
        read({ bank: "Sicredi", amount: "750,00", due: "2027-01-15" }),
      ],
      T,
    );
    expect(r[0]).toMatchObject({ amount: "750,00", due: "2027-01-15" });
  });
  it("dois bancos no lote: print sem banco não é adivinhado", () => {
    const r = mergeReads(
      [
        read({ bank: "Nubank" }),
        read({ bank: "Sicredi" }),
        read({ amount: "1,00" }),
      ],
      T,
    );
    expect(r).toHaveLength(3);
    expect(r[2].bank).toBe("");
  });
});
