// Leitura do print por IA (modelo de imagem): a IA só transcreve o que está na tela;
// a escolha da fatura (a próxima a pagar, nunca a paga) e as validações são do app, iguais à leitura no celular.

import { sameBank } from "./bank-colors";
import { BANKS } from "./bank-list";
import { pickBlock, type ScreenRead } from "./card-bill";

export const PRINT_TOOL = {
  name: "registrar_print",
  description:
    "Registra o que está escrito no print do app do banco. Só o que aparece na tela; o resto fica null.",
  input_schema: {
    type: "object",
    properties: {
      banco: {
        type: ["string", "null"],
        description:
          "Banco ou fintech dono da conta ou do cartão desta tela (ex.: Nubank, Sicredi, Itaú). Ignore bancos que aparecem só como atalho ou conta conectada. null se a tela não deixar claro.",
      },
      saldo_conta: {
        type: ["number", "null"],
        description:
          "Saldo da conta em reais, com ponto decimal (ex.: 214.43). Negativo se a tela mostrar menos (ex.: -R$ 5.000,00 vira -5000). 0 se mostrar R$ 0,00. 'Saldo + limite' não é o saldo. null se não houver saldo de conta na tela.",
      },
      limite_disponivel: {
        type: ["number", "null"],
        description:
          "Limite disponível do cartão de crédito em reais. 0 se a tela disser que usou todo o limite. null se não aparecer.",
      },
      limite_total: {
        type: ["number", "null"],
        description:
          "Limite total (aprovado, definido) do cartão em reais. null se não aparecer.",
      },
      faturas: {
        type: "array",
        description:
          "Cada fatura do cartão que a tela mostra com valor. 'Próximas faturas' (soma de parcelas futuras) e 'Pagamento mínimo' não são faturas.",
        items: {
          type: "object",
          properties: {
            valor: {
              type: ["number", "null"],
              description: "Valor total da fatura em reais.",
            },
            vencimento: {
              type: ["string", "null"],
              description: "Data de vencimento AAAA-MM-DD, se aparecer.",
            },
            fechamento: {
              type: ["string", "null"],
              description: "Data de fechamento AAAA-MM-DD, se aparecer.",
            },
            situacao: {
              type: "string",
              enum: ["aberta", "fechada", "paga", "futura"],
              description:
                "paga: a tela diz que foi paga ou mostra pagamento recebido do valor. aberta: fatura atual. fechada: fechou e não está paga. futura: próxima fatura de um mês adiante.",
            },
          },
          required: ["valor", "vencimento", "fechamento", "situacao"],
        },
      },
    },
    required: [
      "banco",
      "saldo_conta",
      "limite_disponivel",
      "limite_total",
      "faturas",
    ],
  },
} as const;

export function printPrompt(today: string) {
  return [
    `Hoje é ${today}. Este é um print do app de um banco brasileiro.`,
    "Registre só o que está escrito na tela, com a ferramenta registrar_print.",
    "Não calcule, não estime e não complete nada: o que não aparecer fica null.",
    "Datas sem ano (ex.: '15 de jan.', 'Fecha 10 Jan'): use o ano que deixa a data mais perto de hoje.",
  ].join("\n");
}

const MAX = 100_000_000_00; // R$ 100 milhões, em centavos

function cents(v: unknown, signed = false): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || (v < 0 && !signed))
    return null;
  const c = Math.round(v * 100);
  return Math.abs(c) <= MAX ? c : null;
}

function date(v: unknown, today: string): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  const diff = Math.abs(t - Date.parse(today)) / 86400000;
  return diff <= 400 ? v : null;
}

function bankName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.trim().slice(0, 40);
  if (!n) return null;
  return BANKS.find((b) => sameBank(b, n)) ?? n;
}

/** Converte o que a IA devolveu no mesmo formato da leitura no celular. null se veio fora do formato. */
export function fromAi(input: unknown, today: string): ScreenRead | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const list = Array.isArray(o.faturas) ? o.faturas : [];
  const blocks = list
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .map((f) => ({
      amount: cents(f.valor) || null,
      due: date(f.vencimento, today),
      close: date(f.fechamento, today),
      paid: f.situacao === "paga",
    }));
  const best = pickBlock(blocks, today);
  const onlyPaid = !best && blocks.some((b) => b.paid && b.amount !== null);
  const balanceCents = cents(o.saldo_conta, true); // saldo pode ser negativo (cheque especial)
  const freeCents = cents(o.limite_disponivel);
  const limitCents = cents(o.limite_total) || null;
  const card =
    !!best ||
    onlyPaid ||
    freeCents !== null ||
    limitCents !== null ||
    blocks.length > 0;
  return {
    amountCents: best?.amount ?? null,
    dueDate: best?.due ?? null,
    billCloseDate: best?.close ?? null,
    onlyPaid,
    freeCents,
    candidates: [],
    kind: card ? "credit" : balanceCents !== null ? "bank" : null,
    bank: bankName(o.banco),
    limitCents,
    closeDate: best?.close ?? null,
    balanceCents,
  };
}
