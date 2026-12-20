// Texto do lembrete diário — puro, testado no projeto (src/lib/push-message.test.ts).
export type Item = {
  description: string;
  due: string;
  amount: number | null;
  paid: number;
};

const brl = (c: number) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function label(i: Item) {
  if (i.amount === null) return `${i.description} (valor a informar)`;
  return `${i.description} ${brl(Math.max(i.amount - i.paid, 0))}`;
}
function list(items: Item[]) {
  const shown = items.slice(0, 3).map(label).join(" · ");
  return items.length > 3 ? `${shown} e mais ${items.length - 3}` : shown;
}

/** Cartão que fechou ontem e ainda não teve a fatura atualizada. */
export type ClosedCard = { id: string; name: string };

function cardsLine(cards: ClosedCard[]) {
  const all = cards.map((c) => c.name);
  const names =
    all.length > 2
      ? `${all.slice(0, 2).join(", ")} e mais ${all.length - 2}`
      : all.join(" e ");
  return `${names} ${cards.length === 1 ? "fechou" : "fecharam"}: mande o print ou o PDF da fatura.`;
}

export function message(
  items: Item[],
  today: string,
  tomorrow: string,
  monday: boolean,
  cards: ClosedCard[] = [],
) {
  const bills = billsMessage(items, today, tomorrow, monday);
  if (!cards.length) return bills;
  if (bills) return { ...bills, body: `${bills.body}\n${cardsLine(cards)}` };
  // Um toque: um cartão abre a fatura dele; vários abrem o envio de vários prints.
  return {
    title:
      cards.length === 1
        ? `Fatura do ${cards[0].name} fechou`
        : "Faturas fecharam",
    body: cardsLine(cards),
    url:
      cards.length === 1
        ? `/cartoes/${cards[0].id}/atualizar`
        : "/cartoes/print",
  };
}

function billsMessage(
  items: Item[],
  today: string,
  tomorrow: string,
  monday: boolean,
): { title: string; body: string; url?: string } | null {
  const hoje = items.filter((i) => i.due === today);
  const amanha = items.filter((i) => i.due === tomorrow);
  const vencidas = items.filter((i) => i.due < today).length;
  const extra =
    monday && vencidas > 0
      ? `\n${vencidas} ${vencidas === 1 ? "conta vencida esperando" : "contas vencidas esperando"}.`
      : "";
  if (hoje.length) {
    const title =
      hoje.length === 1
        ? `Vence hoje: ${hoje[0].description}`
        : `${hoje.length} contas vencem hoje`;
    const body =
      list(hoje) + (amanha.length ? `\nAmanhã: ${list(amanha)}` : "") + extra;
    return { title, body };
  }
  if (amanha.length) {
    const title =
      amanha.length === 1
        ? `Vence amanhã: ${amanha[0].description}`
        : `${amanha.length} contas vencem amanhã`;
    return { title, body: list(amanha) + extra };
  }
  if (monday && vencidas > 0) {
    return {
      title: vencidas === 1 ? "1 conta vencida" : `${vencidas} contas vencidas`,
      body: "Abra o app para pagar ou marcar as que já foram pagas.",
    };
  }
  return null;
}
