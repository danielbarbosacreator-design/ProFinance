// Notificação de teste para os aparelhos de quem pediu (JWT verificado pelo gateway).
import { json, sendTo, sql, type Sub } from "../_shared/push.ts";

function userId(req: Request): string | null {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const sub = JSON.parse(atob(b64)).sub;
    return typeof sub === "string" && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const uid = userId(req);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const subs = await sql<Sub[]>`select id, endpoint, p256dh, auth from public.push_subscriptions where user_id = ${uid}`;
  if (!subs.length) return json({ sent: 0, gone: 0, failed: 0 });
  const r = await sendTo(subs, {
    title: "Lembretes ativados",
    body: "Às 8h, quando houver algo que mereça sua atenção. Nada além disso.",
    url: "/painel",
    tag: "pf-teste",
  });
  return json(r);
});
