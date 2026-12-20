// Agendado (7h e 19h de Brasília): busca os bancos de todo mundo que conectou.
import { json, sql, syncSafely, type Link } from "../_shared/pluggy.ts";

function safeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const [cfg] = await sql`select cron_secret from private.push_config where id`;
  if (!cfg || !safeEqual(req.headers.get("x-cron-secret") ?? "", cfg.cron_secret)) return json({ error: "forbidden" }, 403);
  const links = await sql<Link[]>`select user_id, household_id, client_id, secret_id, item_ids from private.pluggy_links`;
  const results = [];
  for (const link of links) results.push(await syncSafely(link, { fresh: true }));
  return json({ links: links.length, ok: results.filter((r) => r.ok).length });
});
