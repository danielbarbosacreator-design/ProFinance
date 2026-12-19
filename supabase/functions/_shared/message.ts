// Texto do lembrete diário — puro, testado no projeto (src/lib/push-message.test.ts).
export type Item = { description: string; due: string; amount: number | null; paid: number };

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function label(i: Item) {
  if (i.amount === null) return `${i.description} (valor a informar)`;
  return `${i.description} ${brl(Math.max(i.amount - i.paid, 0))}`;
}
function list(items: Item[]) {
  const shown = items.slice(0, 3).map(label).join(" · ");
  return items.length > 3 ? `${shown} e mais ${items.length - 3}` : shown;
}

export function message(items: Item[], today: string, tomorrow: string, monday: boolean) {
  const hoje = items.filter((i) => i.due === today);
  const amanha = items.filter((i) => i.due === tomorrow);
  const vencidas = items.filter((i) => i.due < today).length;
  const extra = monday && vencidas > 0 ? `\n${vencidas} ${vencidas === 1 ? "conta vencida esperando" : "contas vencidas esperando"}.` : "";
  if (hoje.length) {
    const title = hoje.length === 1 ? `Vence hoje: ${hoje[0].description}` : `${hoje.length} contas vencem hoje`;
    const body = list(hoje) + (amanha.length ? `\nAmanhã: ${list(amanha)}` : "") + extra;
    return { title, body };
  }
  if (amanha.length) {
    const title = amanha.length === 1 ? `Vence amanhã: ${amanha[0].description}` : `${amanha.length} contas vencem amanhã`;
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
