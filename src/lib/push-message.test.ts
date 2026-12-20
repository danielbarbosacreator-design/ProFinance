import { describe, expect, it } from "vitest";
import { message, type Item } from "../../supabase/functions/_shared/message";

const it_ = (
  description: string,
  due: string,
  amount: number | null,
  paid = 0,
): Item => ({ description, due, amount, paid });
const T = "2026-12-20";
const TM = "2026-12-21";

describe("mensagem do lembrete diário", () => {
  it("avisa as de hoje com o que falta pagar e as de amanhã", () => {
    const m = message(
      [
        it_("Best", T, 15000),
        it_("Contabilidade", T, 40000, 10000),
        it_("Luz", TM, null),
      ],
      T,
      TM,
      false,
    );
    expect(m?.title).toBe("2 contas vencem hoje");
    expect(m?.body).toContain("Contabilidade R$");
    expect(m?.body).toContain("300,00");
    expect(m?.body).toContain("Amanhã: Luz (valor a informar)");
  });
  it("uma só conta amanhã usa o nome no título", () => {
    expect(message([it_("Shopee", TM, 21562)], T, TM, false)?.title).toBe(
      "Vence amanhã: Shopee",
    );
  });
  it("sem nada hoje/amanhã não envia, exceto resumo das vencidas na segunda", () => {
    const vencidas = [
      it_("Dízimo", "2026-12-01", 65000),
      it_("Cassol", "2026-12-01", 23803),
    ];
    expect(message(vencidas, T, TM, false)).toBeNull();
    expect(message(vencidas, T, TM, true)?.title).toBe("2 contas vencidas");
  });
  it("lista no máximo 3 e resume o resto", () => {
    const m = message(
      ["A", "B", "C", "D", "E"].map((n) => it_(n, T, 100)),
      T,
      TM,
      false,
    );
    expect(m?.body).toMatch(/e mais 2$/);
  });
});

describe("lembrete de cartão que fechou", () => {
  const nu = { id: "c1", name: "Nubank" };
  const si = { id: "c2", name: "Sicredi" };
  it("só um cartão: abre direto a fatura dele", () => {
    expect(message([], "2026-12-11", "2026-12-12", false, [nu])).toEqual({
      title: "Fatura do Nubank fechou",
      body: "Nubank fechou: mande o print ou o PDF da fatura.",
      url: "/cartoes/c1/atualizar",
    });
  });
  it("vários cartões: abre o envio de vários prints", () => {
    const r = message([], "2026-12-11", "2026-12-12", false, [nu, si]);
    expect(r?.title).toBe("Faturas fecharam");
    expect(r?.url).toBe("/cartoes/print");
  });
  it("junto com contas do dia: vira uma linha a mais", () => {
    const r = message(
      [{ description: "Luz", due: "2026-12-11", amount: 10000, paid: 0 }],
      "2026-12-11",
      "2026-12-12",
      false,
      [nu, si],
    );
    expect(r?.title).toBe("Vence hoje: Luz");
    expect(r?.body).toContain("Nubank e Sicredi fecharam");
  });
});
