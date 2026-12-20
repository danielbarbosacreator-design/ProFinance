import { describe, expect, it } from "vitest";
import {
  matchPayments,
  nameOverlap,
  type MatchBill,
  type MatchTx,
} from "./matches";

// Casos reais de dezembro (valores e descrições como vieram do banco).
const bill = (over: Partial<MatchBill>): MatchBill => ({
  id: over.description ?? "b",
  direction: "payable",
  description: "x",
  amountCents: null,
  dueDate: null,
  referenceMonth: "2026-12-01",
  ...over,
});
let n = 0;
const tx = (over: Partial<MatchTx>): MatchTx => ({
  id: `t${++n}`,
  accountId: "a",
  ownerId: "u",
  occurredOn: "2026-12-10",
  description: "x",
  amountCents: 0,
  direction: "out",
  accountKind: "bank",
  institution: "Nubank",
  ...over,
});
const run = (bills: MatchBill[], txs: MatchTx[], dismissed: string[] = []) =>
  matchPayments({
    bills,
    txs,
    usedTxIds: new Set(),
    dismissed: new Set(dismissed),
    memberNames: ["Daniel Barbosa", "adrielibernardo"],
  });

describe("nameOverlap", () => {
  it("acha o nome pelo começo da palavra", () => {
    expect(
      nameOverlap(
        "Contabilidade",
        "Transferência enviada pelo Pix|REGENCIA SERVICOS CONTABEIS LTDA",
      ),
    ).toBe(true);
    expect(nameOverlap("Paulo", "PIX RECEBIDO   PAULO SERGIO NESI")).toBe(true);
    expect(
      nameOverlap(
        "Best",
        "Transferência enviada pelo Pix|FACEBOOK SERVICOS ONLINE",
      ),
    ).toBe(false);
    expect(nameOverlap("F01 Sicredi Amor", "qualquer coisa")).toBe(false);
  });
});

describe("matchPayments com os casos de dezembro", () => {
  it("fatura do Sicredi: valor igual e conta cita o banco → certeza", () => {
    const [s] = run(
      [
        bill({
          description: "F01 Sicredi Amor",
          amountCents: 98238,
          dueDate: "2026-12-15",
        }),
      ],
      [
        tx({
          institution: "Sicredi",
          accountKind: "credit",
          direction: "in",
          amountCents: 98238,
          occurredOn: "2026-12-14",
          description: "TRA-3915211",
        }),
        tx({
          institution: "Sicredi",
          direction: "out",
          amountCents: 98238,
          occurredOn: "2026-12-14",
          description: "PAGAMENTO DE FATURA CARTAO CREDITO VIA DEBITO",
        }),
      ],
    );
    expect(s).toMatchObject({ sure: true, why: "fatura", fillsAmount: false });
  });

  it("fatura do Nubank sem valor: sugere com o valor do banco (confira)", () => {
    const [s] = run(
      [
        bill({
          description: "F01 Nubank",
          amountCents: null,
          dueDate: "2026-12-08",
        }),
      ],
      [
        tx({
          institution: "Nubank",
          accountKind: "credit",
          direction: "in",
          amountCents: 69963,
          occurredOn: "2026-12-18",
          description: "Pagamento recebido",
        }),
      ],
    );
    expect(s).toMatchObject({ sure: false, fillsAmount: true, why: "fatura" });
    expect(s.tx.amountCents).toBe(69963);
  });

  it("conta sem valor: usa o pagamento cheio da fatura, não um parcial pequeno mais perto da data", () => {
    const [s] = run(
      [
        bill({
          description: "F01 Nubank",
          amountCents: null,
          dueDate: "2026-12-08",
        }),
      ],
      [
        tx({
          institution: "Nubank",
          direction: "out",
          amountCents: 2000,
          occurredOn: "2026-12-03",
          description: "Pagamento de fatura",
        }),
        tx({
          institution: "Nubank",
          accountKind: "credit",
          direction: "in",
          amountCents: 69963,
          occurredOn: "2026-12-18",
          description: "Pagamento recebido",
        }),
      ],
    );
    expect(s.tx.amountCents).toBe(69963);
  });

  it("contabilidade: escolhe o Pix com nome parecido, ignora Facebook e transferência para si", () => {
    const right = tx({
      amountCents: 40000,
      occurredOn: "2026-12-03",
      description:
        "Transferência enviada pelo Pix|REGENCIA SERVICOS CONTABEIS LTDA",
    });
    const out = run(
      [
        bill({
          description: "Contabilidade",
          amountCents: 40000,
          dueDate: "2026-12-20",
        }),
      ],
      [
        tx({
          institution: "Sicredi",
          amountCents: 40000,
          occurredOn: "2026-12-03",
          description:
            "PAGAMENTO PIX|13347016000117 FACEBOOK SERVICOS ONLINE DO BRASIL LTDA.",
        }),
        tx({
          institution: "Santander Empresas",
          amountCents: 40000,
          occurredOn: "2026-12-02",
          description: "PIX ENVIADO   DANIEL BARBOSA DA SILVA",
        }),
        right,
      ],
    );
    expect(out).toHaveLength(1);
    expect(out[0].tx.id).toBe(right.id);
  });

  it("valor igual sem nome parecido não vira sugestão para conta a pagar", () => {
    expect(
      run(
        [
          bill({
            description: "Best",
            amountCents: 15000,
            dueDate: "2026-12-20",
          }),
          bill({ description: "Dra. Flávia", amountCents: 25000 }),
        ],
        [
          tx({
            amountCents: 15000,
            occurredOn: "2026-12-08",
            description: "Pix|FACEBOOK SERVICOS ONLINE",
          }),
          tx({
            amountCents: 25000,
            occurredOn: "2026-12-01",
            description: "Pix|FACEBOOK",
          }),
        ],
      ),
    ).toHaveLength(0);
  });

  it("entrada: Paulo pelo nome; transferência de si mesmo não conta", () => {
    const out = run(
      [
        bill({
          description: "Paulo",
          direction: "receivable",
          amountCents: 315000,
        }),
      ],
      [
        tx({
          institution: "Nubank",
          direction: "in",
          amountCents: 315000,
          occurredOn: "2026-12-18",
          description: "Transferência Recebida|DANIEL BARBOSA DA SILVA",
        }),
        tx({
          institution: "Santander Empresas",
          direction: "in",
          amountCents: 315000,
          occurredOn: "2026-12-17",
          description: "PIX RECEBIDO   PAULO SERGIO NESI",
        }),
      ],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ sure: true, why: "nome" });
    expect(out[0].tx.description).toContain("PAULO");
  });

  it("transferência da Adriele (nome grudado no perfil) também é movimento de casa", () => {
    expect(
      run(
        [
          bill({
            description: "Freela",
            direction: "receivable",
            amountCents: 50000,
          }),
        ],
        [
          tx({
            direction: "in",
            amountCents: 50000,
            description: "PIX RECEBIDO ADRIELI BERNARDO SILVA",
          }),
        ],
      ),
    ).toHaveLength(0);
  });

  it("entrada só pelo valor, no mês da conta (confira); mês anterior não conta", () => {
    const out = run(
      [
        bill({
          description: "Auto Excelência",
          direction: "receivable",
          amountCents: 70000,
        }),
      ],
      [
        tx({
          direction: "in",
          amountCents: 70000,
          occurredOn: "2026-11-16",
          description: "PIX RECEBIDO   GC ADMINISTRADORA DE NEGO",
        }),
        tx({
          direction: "in",
          amountCents: 70000,
          occurredOn: "2026-12-15",
          description: "PIX RECEBIDO   GC ADMINISTRADORA DE NEGO",
        }),
      ],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ sure: false, why: "valor" });
    expect(out[0].tx.occurredOn).toBe("2026-12-15");
  });

  it("descartada não volta, e movimentação usada não serve para duas contas", () => {
    const t = tx({
      direction: "in",
      amountCents: 70000,
      occurredOn: "2026-12-15",
      description: "PIX RECEBIDO GC",
    });
    const b1 = bill({
      id: "b1",
      description: "Auto Excelência",
      direction: "receivable",
      amountCents: 70000,
    });
    const b2 = bill({
      id: "b2",
      description: "Outro cliente",
      direction: "receivable",
      amountCents: 70000,
    });
    expect(run([b1, b2], [t])).toHaveLength(1);
    expect(run([b1], [t], [`b1|${t.id}`])).toHaveLength(0);
  });
});
