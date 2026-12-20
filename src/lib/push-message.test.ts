import { describe, expect, it } from "vitest";
import {
  briefing,
  firstName,
  type Briefing,
  type Item,
} from "../../supabase/functions/_shared/message";

const T = "2026-12-21"; // segunda
const item = (
  description: string,
  due: string,
  amount: number | null,
  paid = 0,
): Item => ({
  description,
  due,
  amount,
  paid,
});
const base = (p: Partial<Briefing>): Briefing => ({
  name: "Daniel",
  today: T,
  tomorrow: "2026-12-22",
  monday: false,
  firstOfMonth: false,
  monthName: "dezembro",
  bills: [],
  incomes: [],
  week: null,
  month: null,
  cards: [],
  ...p,
});

describe("lembrete do dia, no tom de quem está no comando", () => {
  it("vencem hoje: nome, total e quem são; amanhã e entradas como linhas", () => {
    const r = briefing(
      base({
        bills: [
          item("Fatura Santander · Daniel", T, 525275),
          item("Shopee", T, 21562),
          item("Best", T, 15000),
          item("Luz", "2026-12-22", 18000),
        ],
        incomes: [item("Marketeria", T, 650000)],
      }),
    );
    expect(r?.title).toBe("Daniel, hoje vencem 3 compromissos");
    expect(r?.body).toContain("no total. Fatura Santander, Shopee e Best.");
    expect(r?.body).toContain("Amanhã: R$");
    expect(r?.body).toContain("Entram hoje: R$");
    expect(r?.url).toBe("/painel");
  });
  it("um só vencimento hoje, com o que falta pagar", () => {
    const r = briefing(base({ bills: [item("Unimed", T, 77524, 24)] }));
    expect(r?.title).toBe("Daniel, hoje vence Unimed");
    expect(r?.body.startsWith("R$")).toBe(true);
  });
  it("entrada prevista para hoje: confirmar quando cair, abre as entradas", () => {
    const r = briefing(base({ incomes: [item("Marketeria", T, 650000)] }));
    expect(r?.title).toMatch(
      /^Marketeria: R\$\s?6\.500,00 previstos para hoje$/,
    );
    expect(r?.body).toContain("Confirme quando cair");
    expect(r?.url).toBe("/painel#entradas");
  });
  it("segunda sem nada hoje ou amanhã: a semana; atraso pede atenção e abre a conferência", () => {
    const r = briefing(
      base({
        monday: true,
        week: { count: 4, cents: 123309 },
        bills: [item("Dízimo", "2026-12-01", 65000)],
      }),
    );
    expect(r?.title).toBe("Sua semana, Daniel");
    expect(r?.body).toMatch(
      /^4 compromissos, R\$\s?1\.233,09\. 1 compromisso pede sua atenção\.$/,
    );
    expect(r?.url).toBe("/contas/vencidas");
    const ok = briefing(base({ monday: true, week: { count: 0, cents: 0 } }));
    expect(ok?.body).toBe("Nenhum compromisso até domingo. Nada em atraso.");
  });
  it("dia 1: o mês está aberto e quais faturas faltam", () => {
    const r = briefing(
      base({
        firstOfMonth: true,
        monthName: "janeiro",
        month: { count: 19, cents: 1000000, awaiting: ["Sicoob", "Santander"] },
      }),
    );
    expect(r?.title).toBe("Janeiro está aberto");
    expect(r?.body).toContain("Faltam as faturas do Sicoob e do Santander.");
  });
  it("dia 1 com entrada: a abertura do mês vem primeiro, a entrada vira linha", () => {
    const r = briefing(
      base({
        firstOfMonth: true,
        monthName: "janeiro",
        month: { count: 3, cents: 222454, awaiting: [] },
        incomes: [item("Marketeria", T, 650000)],
      }),
    );
    expect(r?.title).toBe("Janeiro está aberto");
    expect(r?.body).toMatch(/Entram hoje: R\$\s?6\.500,00\./);
  });
  it("só cartão que fechou: um abre a fatura dele, vários abrem os prints", () => {
    const one = briefing(base({ cards: [{ id: "c1", name: "Nubank" }] }));
    expect(one).toEqual({
      title: "A fatura do Nubank fechou",
      body: "Envie o print e o mês fica completo.",
      url: "/cartoes/c1/atualizar",
    });
    const two = briefing(
      base({
        cards: [
          { id: "c1", name: "Nubank" },
          { id: "c2", name: "Sicredi" },
        ],
      }),
    );
    expect(two?.title).toBe("As faturas do Nubank e do Sicredi fecharam");
    expect(two?.url).toBe("/cartoes/print");
  });
  it("nada para dizer: silêncio (vencidas fora da segunda não viram aviso)", () => {
    expect(
      briefing(base({ bills: [item("Dízimo", "2026-12-01", 65000)] })),
    ).toBeNull();
  });
  it("sem nome de verdade, sem saudação", () => {
    expect(
      briefing(base({ name: null, bills: [item("Luz", T, 18000)] }))?.title,
    ).toBe("Hoje vence Luz");
    expect(firstName("Daniel Barbosa")).toBe("Daniel");
    expect(firstName("adrielibernardo")).toBeNull();
    expect(firstName("Adriele")).toBe("Adriele");
    expect(firstName(null)).toBeNull();
  });
  it("dia 1: mês anterior quitado e última parcela entram como linhas", () => {
    const r = briefing(
      base({
        firstOfMonth: true,
        monthName: "março",
        month: {
          count: 4,
          cents: 289000,
          awaiting: [],
          closedPrev: "fevereiro",
          lasts: [item("Carro · 24/24", "2027-03-10", 85000)],
        },
      }),
    );
    expect(r?.title).toBe("Março está aberto");
    expect(r?.body.split("\n")[0]).toBe(
      "Fevereiro encerrado com tudo quitado.",
    );
    expect(r?.body).toMatch(
      /Carro: última parcela neste mês\. Depois dela, R\$\s?850,00 a menos por mês\./,
    );
  });
  it("vence hoje a última parcela: diz que é a última", () => {
    const r = briefing(
      base({ bills: [{ ...item("Carro", T, 85000), last: true }] }),
    );
    expect(r?.body).toMatch(/850,00\. É a última parcela\./);
  });
  it("sexta sem nada até segunda e sem atraso: fim de semana livre", () => {
    const r = briefing(base({ weekendUntil: "2026-12-24" }));
    expect(r).toEqual({
      title: "Fim de semana livre, Daniel",
      body: "Nada vence até segunda.",
      url: "/painel",
    });
  });
  it("sexta com atraso ou algo na segunda: não diz que o fim de semana é livre", () => {
    expect(
      briefing(
        base({
          weekendUntil: "2026-12-24",
          bills: [item("Luz", "2026-12-10", 9000)],
        }),
      ),
    ).toBeNull();
    expect(
      briefing(
        base({
          weekendUntil: "2026-12-24",
          bills: [item("Luz", "2026-12-24", 9000)],
        }),
      ),
    ).toBeNull();
  });
});
