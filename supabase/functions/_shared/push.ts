// Envio de notificações (Web Push) — compartilhado pelas funções push-daily e push-test.
// As chaves VAPID são geradas aqui na primeira execução e ficam só no banco (schema private).
import postgres from "npm:postgres@3.4.5";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

export const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 5 });

let server: webpush.ApplicationServer | null = null;

export async function appServer(): Promise<webpush.ApplicationServer> {
  if (server) return server;
  const [cfg] = await sql`select vapid_keys from private.push_config where id`;
  let exported = (cfg?.vapid_keys ?? null) as webpush.ExportedVapidKeys | null;
  if (!exported) {
    const keys = await webpush.generateVapidKeys({ extractable: true });
    const fresh = await webpush.exportVapidKeys(keys);
    const publicKey = await webpush.exportApplicationServerKey(keys);
    const won = await sql`
      update private.push_config
      set vapid_keys = ${JSON.stringify(fresh)}::text::jsonb, app_server_key = ${publicKey}
      where id and vapid_keys is null
      returning id`;
    if (won.length) exported = fresh;
    else exported = (await sql`select vapid_keys from private.push_config where id`)[0].vapid_keys;
  }
  // Aceita também o formato antigo (JSON guardado como texto).
  if (typeof exported === "string") exported = JSON.parse(exported) as webpush.ExportedVapidKeys;
  const vapidKeys = await webpush.importVapidKeys(exported!, { extractable: false });
  server = await webpush.ApplicationServer.new({ contactInformation: "https://profinance-puce.vercel.app", vapidKeys });
  return server;
}

export type Sub = { id: string; endpoint: string; p256dh: string; auth: string };
export type Payload = { title: string; body: string; url: string; tag: string };

/** Envia para cada aparelho; remove os que não existem mais (410/404). */
export async function sendTo(subs: Sub[], payload: Payload) {
  const as = await appServer();
  let sent = 0;
  let gone = 0;
  let failed = 0;
  for (const s of subs) {
    try {
      await as
        .subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(JSON.stringify(payload), { ttl: 43200 } as webpush.PushMessageOptions);
      sent++;
      await sql`update public.push_subscriptions set last_sent_at = now() where id = ${s.id}`;
    } catch (e) {
      const status = e instanceof webpush.PushMessageError ? e.response.status : 0;
      if (status === 404 || status === 410) {
        gone++;
        await sql`delete from public.push_subscriptions where id = ${s.id}`;
      } else {
        failed++;
        console.error("push falhou", s.id, status, String(e));
      }
    }
  }
  return { sent, gone, failed };
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
