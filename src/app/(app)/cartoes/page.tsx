import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AnimatedMoney } from "@/components/motion/animated-money";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { APP_TIME_ZONE, monthLabel, shortDate, todayISO } from "@/lib/dates";
import { bankSummary, cardPurchasesInMonth, oldestDataAt, syncErrorMessage, type BankAccount, type BankTx, type CardView } from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { ConnectForm } from "./connect-form";
import { SyncControls } from "./sync-controls";

export const metadata: Metadata = { title: "Cartões" };

export default function CardsPage({ searchParams }: PageProps<"/cartoes">) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <Suspense fallback={<CardsSkeleton />}>
          <Cards searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTransition>
  );
}

function CardsSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="h-9 w-32 animate-pulse rounded-full bg-card" />
      <div className="h-48 animate-pulse rounded-[28px] bg-card" />
      <div className="h-32 animate-pulse rounded-[22px] bg-card" />
      <div className="h-32 animate-pulse rounded-[22px] bg-card" />
    </div>
  );
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toAccount(r: Row): BankAccount {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    institution: String(r.institution),
    kind: r.kind === "credit" ? "credit" : "bank",
    name: String(r.name),
    number: (r.number as string | null) ?? null,
    balanceCents: num(r.balance_cents),
    creditLimitCents: num(r.credit_limit_cents),
    availableLimitCents: num(r.available_limit_cents),
    billCents: num(r.bill_cents),
    billDueDate: (r.bill_due_date as string | null) ?? null,
    dataAt: (r.data_at as string | null) ?? null,
    updatedAt: String(r.updated_at),
  };
}

function toTx(r: Row): BankTx {
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    ownerId: String(r.owner_id),
    occurredOn: String(r.occurred_on),
    description: String(r.description),
    amountCents: Number(r.amount_cents),
    direction: r.direction === "in" ? "in" : "out",
  };
}

const TX_COLS = "id, account_id, owner_id, occurred_on, description, amount_cents, direction";

function syncedLabel(iso: string, today: string) {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(d);
  return day === today ? `hoje às ${time}` : `${shortDate(day)} às ${time}`;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

async function Cards({ searchParams }: { searchParams: PageProps<"/cartoes">["searchParams"] }) {
  const sp = await searchParams;
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");

  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const names = new Map(household.members.map((m) => [m.userId, firstName(m.name)]));
  const de = typeof sp.de === "string" && names.has(sp.de) ? sp.de : null;

  const supabase = await createClient();
  let recentQ = supabase.from("bank_transactions").select(TX_COLS).eq("direction", "out").order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(15);
  let monthQ = supabase.from("bank_transactions").select(TX_COLS).eq("direction", "out").gte("occurred_on", monthStart).limit(3000);
  if (de) {
    recentQ = recentQ.eq("owner_id", de);
    monthQ = monthQ.eq("owner_id", de);
  }
  const [accRes, recentRes, monthRes, statusRes] = await Promise.all([
    supabase
      .from("bank_accounts")
      .select("id, owner_id, institution, kind, name, number, balance_cents, credit_limit_cents, available_limit_cents, bill_cents, bill_due_date, data_at, updated_at")
      .order("institution")
      .order("name"),
    recentQ,
    monthQ,
    supabase.rpc("pluggy_link_status"),
  ]);

  const all = ((accRes.data ?? []) as Row[]).map(toAccount);
  const owners = [...new Set(all.map((a) => a.ownerId))];
  const accounts = de ? all.filter((a) => a.ownerId === de) : all;
  const byId = new Map(all.map((a) => [a.id, a]));
  const recent = ((recentRes.data ?? []) as Row[]).map(toTx);
  const monthTxs = ((monthRes.data ?? []) as Row[]).map(toTx);
  const status = ((statusRes.data ?? []) as { connected: boolean; last_sync_at: string | null; last_error: string | null }[])[0] ?? null;

  const s = bankSummary(accounts);
  const purchases = cardPurchasesInMonth(monthTxs, new Set(s.cards.map((c) => c.id)), monthStart);
  const who = (id: string) => names.get(id) ?? "Alguém";
  const showOwner = household.members.length > 1;

  // Ninguém conectou ainda: só o passo a passo e o formulário.
  if (!all.length && !status) {
    return (
      <>
        <Header />
        <section className="hero-card rise mt-5 rounded-[28px] p-5" style={{ "--d": "60ms" } as React.CSSProperties}>
          <p className="text-xl font-semibold leading-snug">Conecte seus bancos</p>
          <p className="mt-1.5 text-sm text-soft">
            Saldo, limite livre, fatura e compras de cada cartão, com o nome de quem é. Só leitura: nada é pago ou transferido por aqui.
          </p>
          <HowTo />
          <div className="mt-5">
            <ConnectForm />
          </div>
        </section>
      </>
    );
  }

  const error = syncErrorMessage(status?.last_error);
  const dataAt = oldestDataAt(accounts);

  return (
    <>
      <Header />

      {owners.length > 1 && (
        <nav className="rise mt-4 flex gap-2 overflow-x-auto" aria-label="De quem" style={{ "--d": "30ms" } as React.CSSProperties}>
          {[null, ...owners].map((id) => {
            const active = de === id;
            return (
              <Link
                key={id ?? "todos"}
                href={id ? `/cartoes?de=${id}` : "/cartoes"}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={`press shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  active ? "bg-ink text-paper" : "bg-veil/[0.06] text-muted"
                }`}
              >
                {id ? who(id) : "Todos"}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Os dois números, lado a lado e nunca somados */}
      <section className="hero-card rise mt-4 rounded-[28px] p-5" style={{ "--d": "60ms" } as React.CSSProperties}>
        <div className="grid grid-cols-2 gap-4">
          <Figure
            label="Dinheiro em conta"
            cents={s.cashCents}
            known={s.hasCash}
            lines={s.banks.map((b) => ({ id: b.id, label: showOwner ? `${b.institution} · ${who(b.ownerId)}` : b.institution, cents: b.balanceCents }))}
          />
          <Figure
            label="Limite livre"
            cents={s.freeLimitCents}
            known={s.hasLimit}
            lines={s.cards.map((c) => ({
              id: c.id,
              label: showOwner ? `${c.institution} · ${who(c.ownerId)}` : c.institution,
              cents: c.availableLimitCents === null ? null : Math.max(c.availableLimitCents, 0),
            }))}
          />
        </div>
        {dataAt && <p className="mt-3 text-xs text-muted">Dados do banco de {syncedLabel(dataAt, today)}</p>}
        {s.cards.length > 0 && (
          <p className="mt-4 border-t border-veil/[0.08] pt-3.5 text-sm text-soft">
            Compras nos cartões em {monthLabel(monthStart)}:{" "}
            <span className="money font-semibold text-ink">{formatBRL(purchases.cents)}</span>
            <span className="text-muted">
              {" "}
              · {purchases.count} {purchases.count === 1 ? "compra" : "compras"}
            </span>
          </p>
        )}
      </section>

      {s.cards.length > 0 && (
        <section className="mt-7">
          <h2 className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-wider text-muted">Cartões</h2>
          <ul className="stagger space-y-2.5">
            {s.cards.map((c) => (
              <CardItem key={c.id} card={c} owner={showOwner ? who(c.ownerId) : null} today={today} />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-7">
        <h2 className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-wider text-muted">Últimos gastos</h2>
        {recent.length ? (
          <ul className="divide-y divide-veil/[0.06] overflow-hidden rounded-[22px] border border-veil/[0.07] bg-veil/[0.04]">
            {recent.map((t) => {
              const acc = byId.get(t.accountId);
              const where = acc ? (acc.kind === "credit" ? `Cartão ${acc.institution}` : `Conta ${acc.institution}`) : "Banco";
              return (
                <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">{t.description}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {shortDate(t.occurredOn)} · {where}
                      {showOwner ? ` · ${who(t.ownerId)}` : ""}
                    </p>
                  </div>
                  <span className="money shrink-0 text-[15px] font-semibold">{formatBRL(t.amountCents)}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] px-4 py-5 text-sm text-muted">Nenhum gasto nos últimos dois meses.</p>
        )}
      </section>

      {/* Conexão de quem está logado: cada um conecta os próprios bancos */}
      <section className="mt-7 rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-4">
        {status ? (
          <>
            <p className="font-semibold">Seus bancos</p>
            <p className="mt-0.5 text-sm text-muted">
              {dataAt ? `O banco mandou os dados ${syncedLabel(dataAt, today)}` : "Ainda sem dados do banco"}
            </p>
            <p className="mt-2 text-xs text-muted">
              O MeuPluggy busca no banco cerca de uma vez por dia. O app confere a cada hora e mostra assim que chegar.
            </p>
            {error && <p className="mt-3 rounded-[14px] bg-late-soft px-3.5 py-2.5 text-sm text-late-ink">{error}</p>}
            <SyncControls />
            <details className="mt-4 group" open={status.last_error === "credenciais_invalidas" || status.last_error === "sem_conexoes"}>
              <summary className="cursor-pointer list-none text-sm font-medium text-muted group-open:mb-4">Trocar chaves ou conexões ›</summary>
              <ConnectForm again />
            </details>
          </>
        ) : (
          <details className="group">
            <summary className="cursor-pointer list-none">
              <span className="block font-semibold">Conectar meus bancos</span>
              <span className="mt-0.5 block text-sm text-muted">Cada pessoa conecta os próprios bancos, no próprio login.</span>
            </summary>
            <div className="mt-4">
              <HowTo />
              <div className="mt-5">
                <ConnectForm />
              </div>
            </div>
          </details>
        )}
      </section>
    </>
  );
}

function Header() {
  return (
    <>
      <h1 className="rise text-3xl font-semibold tracking-tight">Cartões</h1>
      <p className="rise mt-1 text-sm text-muted" style={{ "--d": "40ms" } as React.CSSProperties}>
        Contas e cartões de todo mundo, num lugar só.
      </p>
    </>
  );
}

function HowTo() {
  const steps = [
    "No MeuPluggy, abra Acesso via API e deixe ativo, com os bancos marcados.",
    "Copie o Client ID e o Client Secret. O Secret aparece uma vez só: cole direto aqui.",
    "Copie os IDs das conexões (itemId) de cada banco e cole no último campo.",
  ];
  return (
    <ol className="mt-4 space-y-2">
      {steps.map((t, i) => (
        <li key={t} className="flex gap-3 text-sm">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-veil/10 text-xs font-semibold">{i + 1}</span>
          <span className="pt-0.5 text-soft">{t}</span>
        </li>
      ))}
    </ol>
  );
}

function Figure({
  label,
  cents,
  known,
  lines,
}: {
  label: string;
  cents: number;
  known: boolean;
  lines: { id: string; label: string; cents: number | null }[];
}) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-soft">{label}</p>
      {known ? (
        <AnimatedMoney cents={cents} className="money mt-1.5 block truncate text-[24px] font-semibold leading-none sm:text-[28px]" />
      ) : (
        <p className="mt-1.5 text-[24px] font-semibold leading-none text-muted">—</p>
      )}
      {lines.length > 0 && (
        <ul className="mt-3 space-y-1">
          {lines.map((l) => (
            <li key={l.id} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate text-muted">{l.label}</span>
              <span className="money shrink-0 text-soft">{l.cents === null ? "—" : formatBRL(l.cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CardItem({ card, owner, today }: { card: CardView; owner: string | null; today: string }) {
  const bar = card.level === "full" ? "bg-late" : card.level === "near" ? "bg-soon" : "bg-ink";
  const due = card.billDueDate;
  return (
    <li className="rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{card.institution}</p>
          <p className="truncate text-xs text-muted">
            {card.name}
            {card.number ? ` · final ${card.number.slice(-4)}` : ""}
          </p>
        </div>
        {owner && <span className="shrink-0 rounded-full bg-veil/10 px-2.5 py-1 text-xs font-medium">{owner}</span>}
      </div>

      {card.billCents !== null && (
        <p className="mt-3 text-sm">
          <span className="text-muted">Última fatura </span>
          <span className="money font-semibold">{formatBRL(card.billCents)}</span>
          {due && <span className="text-muted"> · {due === today ? "vence hoje" : `${due < today ? "vencimento" : "vence"} ${shortDate(due)}`}</span>}
        </p>
      )}

      {card.usedCents !== null && card.creditLimitCents !== null ? (
        <div className="mt-3">
          <div
            className="h-2 overflow-hidden rounded-full bg-veil/10"
            role="img"
            aria-label={`${card.usedPct}% do limite usado`}
          >
            <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.max(card.usedPct ?? 0, 2)}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between gap-2 text-xs">
            <span className="text-muted">
              Usado <span className="money text-soft">{formatBRL(card.usedCents)}</span> de <span className="money">{formatBRL(card.creditLimitCents)}</span>
            </span>
            <span className={card.level === "full" ? "text-late-ink" : card.level === "near" ? "text-soon-ink" : "text-soft"}>
              Livre <span className="money font-semibold">{formatBRL(Math.max(card.availableLimitCents ?? 0, 0))}</span>
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">O banco não informou o limite deste cartão.</p>
      )}
    </li>
  );
}
