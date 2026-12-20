// "Atualizar agora": busca os bancos de quem pediu (JWT verificado pelo gateway).
import { json, sql, syncSafely, type Link } from "../_shared/pluggy.ts";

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
  const [link] = await sql<Link[]>`select user_id, household_id, client_id, secret_id, item_ids from private.pluggy_links where user_id = ${uid}`;
  if (!link) return json({ ok: false, error: "sem_ligacao" });
  return json(await syncSafely(link, { fresh: true }));
});
