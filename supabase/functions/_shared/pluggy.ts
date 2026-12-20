// Sincronização com o Pluggy (Passport, uso pessoal): contas, cartões, faturas e compras.
// Lê o Client Secret do Vault (só o servidor alcança) e grava no banco do ProFinance.
import postgres from "npm:postgres@3.4.5";

export const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 5 });

const API = "https://api.pluggy.ai";
const DAYS = 62; // compras dos últimos ~2 meses

export type Link = { user_id: string; household_id: string; client_id: string; secret_id: string; item_ids: string[] };

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const cents = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : null);
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

async function get(path: string, apiKey: string) {
  const r = await fetch(API + path, { headers: { "X-API-KEY": apiKey, Accept: "application/json" } });
  if (!r.ok) throw new Error(`pluggy ${path.split("?")[0].replace(/[0-9a-f-]{36}/gi, ":id")} ${r.status}`);
  return r.json();
}

async function apiKeyFor(clientId: string, clientSecret: string) {
  const r = await fetch(API + "/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (r.status === 401 || r.status === 403 || r.status === 400) throw new Error("credenciais_invalidas");
  if (!r.ok) throw new Error(`pluggy auth ${r.status}`);
  const body = await r.json();
  if (!body?.apiKey) throw new Error("credenciais_invalidas");
  return body.apiKey as string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FRESH_MS = 15 * 60_000; // dados com menos de 15 min não pedem de novo (cota do Open Finance)
const WAIT_MS = 45_000;

/**
 * Pede ao Pluggy que busque agora no banco (PATCH /items/{id}) e espera um pouco.
 * Retorna quantas conexões ainda estavam atualizando quando o tempo acabou.
 */
async function refreshItems(items: string[], apiKey: string) {
  let pending: string[] = [];
  for (const id of items) {
    try {
      const it = await get(`/items/${id}`, apiKey);
      if (it?.status === "UPDATING") {
        pending.push(id);
        continue;
      }
      const last = Date.parse(it?.lastUpdatedAt ?? "");
      if (Number.isFinite(last) && Date.now() - last < FRESH_MS) continue;
      const r = await fetch(`${API}/items/${id}`, {
        method: "PATCH",
        headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
        body: "{}",
      });
      if (r.ok) pending.push(id);
      else console.error("pluggy patch item", r.status);
    } catch (e) {
      console.error("pluggy refresh", e instanceof Error ? e.message : e);
    }
  }
  const deadline = Date.now() + WAIT_MS;
  while (pending.length && Date.now() < deadline) {
    await sleep(4000);
    const still: string[] = [];
    for (const id of pending) {
      try {
        const it = await get(`/items/${id}`, apiKey);
        if (it?.status === "UPDATING") still.push(id);
      } catch {
        // segue com o que tiver
      }
    }
    pending = still;
  }
  return pending.length;
}

async function itemIdsFor(apiKey: string, saved: string[]) {
  if (saved.length) return saved;
  try {
    const r = await get("/v2/items", apiKey);
    return (r.results ?? []).map((i: { id: string }) => i.id);
  } catch {
    return [];
  }
}

/** Busca tudo de uma pessoa e grava. Retorna quantas contas e compras vieram. */
export async function syncLink(link: Link, opts: { fresh?: boolean } = {}) {
  const [row] = await sql`select decrypted_secret as secret from vault.decrypted_secrets where id = ${link.secret_id}`;
  if (!row?.secret) throw new Error("segredo_ausente");
  const apiKey = await apiKeyFor(link.client_id, row.secret);
  const items = await itemIdsFor(apiKey, link.item_ids ?? []);
  if (!items.length) throw new Error("sem_conexoes");
  const stillUpdating = opts.fresh ? await refreshItems(items, apiKey) : 0;

  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
  const seen: string[] = [];
  const done: string[] = [];
  const errors: string[] = [];
  let accounts = 0;
  let txs = 0;

  // Um banco com problema não impede os outros de atualizar.
  for (const itemId of items) {
    try {
      const r = await syncItem(itemId);
      accounts += r.accounts;
      txs += r.txs;
      done.push(itemId);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : "erro");
    }
  }

  if (!done.length) throw new Error(errors[0] ?? "erro");
  // contas que sumiram das conexões que atualizaram saem do app
  await sql`delete from public.bank_accounts where owner_id = ${link.user_id} and item_id = any(${done}) and pluggy_account_id <> all(${seen})`;
  await sql`update private.pluggy_links set last_sync_at = now(), last_error = ${errors[0]?.slice(0, 120) ?? null} where user_id = ${link.user_id}`;
  return { accounts, transactions: txs, failed: errors.length, updating: stillUpdating };

  async function syncItem(itemId: string) {
    let accounts = 0;
    let txs = 0;
    const item = await get(`/items/${itemId}`, apiKey);
    const institution: string = item?.connector?.name ?? "Banco";
    const dataAt: string | null = typeof item?.lastUpdatedAt === "string" ? item.lastUpdatedAt : null;
    const accs = (await get(`/accounts?itemId=${itemId}`, apiKey)).results ?? [];

    for (const a of accs) {
      const kind = a.type === "CREDIT" ? "credit" : "bank";
      let billCents: number | null = null;
      let billDue: string | null = day(a.creditData?.balanceDueDate);
      if (kind === "credit") {
        try {
          const bills = (await get(`/bills?accountId=${a.id}`, apiKey)).results ?? [];
          const last = bills
            .filter((b: { dueDate?: string }) => day(b.dueDate))
            .sort((x: { dueDate: string }, y: { dueDate: string }) => y.dueDate.localeCompare(x.dueDate))[0];
          if (last) {
            billCents = cents(last.totalAmount);
            billDue = day(last.dueDate);
          }
        } catch {
          // sem faturas nesse banco: fica só limite e uso
        }
      }

      const [acc] = await sql`
        insert into public.bank_accounts (household_id, owner_id, pluggy_account_id, item_id, institution, kind, name, number,
          balance_cents, credit_limit_cents, available_limit_cents, bill_cents, bill_due_date, data_at, updated_at)
        values (${link.household_id}, ${link.user_id}, ${a.id}, ${itemId}, ${institution}, ${kind},
          ${String(a.name ?? institution).slice(0, 120)}, ${a.number ? String(a.number).slice(0, 40) : null},
          ${cents(a.balance)}, ${cents(a.creditData?.creditLimit)}, ${cents(a.creditData?.availableCreditLimit)},
          ${billCents}, ${billDue}, ${dataAt}, now())
        on conflict (pluggy_account_id) do update set
          household_id = excluded.household_id, owner_id = excluded.owner_id, item_id = excluded.item_id,
          institution = excluded.institution, kind = excluded.kind, name = excluded.name, number = excluded.number,
          balance_cents = excluded.balance_cents, credit_limit_cents = excluded.credit_limit_cents,
          available_limit_cents = excluded.available_limit_cents, bill_cents = excluded.bill_cents,
          bill_due_date = excluded.bill_due_date, data_at = excluded.data_at, updated_at = now()
        returning id`;
      seen.push(a.id);
      accounts++;

      // GET /v2/transactions (por cursor): a lista por página antiga foi desligada (410).
      let path: string | null = `/v2/transactions?accountId=${a.id}&dateFrom=${since}`;
      for (let page = 0; path && page < 10; page++) {
        const r = await get(path, apiKey);
        const rows = (r.results ?? [])
          .filter((t: { id?: string; date?: string }) => t.id && day(t.date))
          .map((t: { id: string; date: string; description?: string; amount?: number; type?: string; category?: string }) => ({
            household_id: link.household_id,
            owner_id: link.user_id,
            account_id: acc.id,
            pluggy_tx_id: t.id,
            occurred_on: day(t.date),
            description: String(t.description || "Movimentação").slice(0, 140),
            amount_cents: Math.abs(cents(t.amount) ?? 0),
            direction: t.type === "DEBIT" ? "out" : "in",
            category: t.category ? String(t.category).slice(0, 60) : null,
          }));
        if (rows.length) {
          await sql`
            insert into public.bank_transactions ${sql(rows, "household_id", "owner_id", "account_id", "pluggy_tx_id", "occurred_on", "description", "amount_cents", "direction", "category")}
            on conflict (pluggy_tx_id) do update set
              occurred_on = excluded.occurred_on, description = excluded.description,
              amount_cents = excluded.amount_cents, direction = excluded.direction, category = excluded.category`;
          txs += rows.length;
        }
        const next = typeof r.next === "string" && r.next.startsWith("?") ? r.next : null;
        path = next ? `/v2/transactions${next}` : null;
      }
    }
    return { accounts, txs };
  }
}

export async function syncSafely(link: Link, opts: { fresh?: boolean } = {}) {
  try {
    return { ok: true, ...(await syncLink(link, opts)) };
  } catch (e) {
    const code = e instanceof Error ? e.message : "erro";
    await sql`update private.pluggy_links set last_error = ${code.slice(0, 120)} where user_id = ${link.user_id}`;
    console.error("pluggy sync falhou", link.user_id, code);
    return { ok: false, error: code };
  }
}
