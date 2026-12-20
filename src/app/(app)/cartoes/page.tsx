import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CardFace } from "@/components/finance/bank-card";
import { AnimatedMoney } from "@/components/motion/animated-money";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { HideValuesToggle } from "@/components/hide-values-toggle";
import {
  getBankAccounts,
  getBankTxs,
  getLinkStatus,
} from "@/lib/finance/bank-data";
import {
  addDays,
  bankSummary,
  bestCardToday,
  cardCycle,
  cardTheme,
  currentBill,
  oldestDataAt,
  syncErrorMessage,
  type BankTx,
  type CardView,
} from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";
import { ConnectForm } from "./connect-form";
import { CartIcon, LastBill, TxRow, firstName, syncedLabel } from "./parts";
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
    <div className="space-y-4" aria-busy="true">
      <div className="h-9 w-32 animate-pulse rounded-full bg-card" />
      <div className="h-20 animate-pulse rounded-[20px] bg-card" />
      <div className="h-64 animate-pulse rounded-[26px] bg-card" />
      <div className="h-64 animate-pulse rounded-[26px] bg-card" />
    </div>
  );
}

async function Cards({
  searchParams,
}: {
  searchParams: PageProps<"/cartoes">["searchParams"];
}) {
  const sp = await searchParams;
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");

  const today = todayISO();
  const names = new Map(
    household.members.map((m) => [m.userId, firstName(m.name)]),
  );
  const de = typeof sp.de === "string" && names.has(sp.de) ? sp.de : null;

  const [all, status, txs] = await Promise.all([
    getBankAccounts(),
    getLinkStatus(),
    getBankTxs({ since: addDays(today, -62), ownerId: de }),
  ]);
  const owners = [...new Set(all.map((a) => a.ownerId))];
  const accounts = de ? all.filter((a) => a.ownerId === de) : all;
  const byId = new Map(all.map((a) => [a.id, a]));
  const who = (id: string) => names.get(id) ?? "Alguém";
  const showOwner = household.members.length > 1;

  // Ninguém conectou ainda: só o passo a passo e o formulário.
  if (!all.length && !status) {
    return (
      <>
        <Header />
        <section
          className="hero-card rise mt-5 rounded-[28px] p-5"
          style={{ "--d": "60ms" } as React.CSSProperties}
        >
          <p className="text-xl font-semibold leading-snug">
            Conecte seus bancos
          </p>
          <p className="mt-1.5 text-sm text-soft">
            Saldo, limite livre, fatura e compras de cada cartão, com o nome de
            quem é. Só leitura: nada é pago ou transferido por aqui.
          </p>
          <HowTo />
          <div className="mt-5">
            <ConnectForm />
          </div>
        </section>
      </>
    );
  }

  const s = bankSummary(accounts);
  const totalLimit = s.cards.reduce((t, c) => t + (c.creditLimitCents ?? 0), 0);
  const lowLimit =
    s.hasLimit && totalLimit > 0 && s.freeLimitCents < totalLimit * 0.2;
  const best = bestCardToday(s.cards, today);
  const missingClose = s.cards.find((c) => !c.closeDay);
  // Parcelas futuras (data adiante) não são gasto ainda: ficam no detalhe do cartão.
  const recent = txs
    .filter((t) => t.direction === "out" && t.occurredOn <= today)
    .slice(0, 8);
  const dataAt = oldestDataAt(accounts);
  const error = syncErrorMessage(status?.last_error);
  const notConnected = household.members.filter(
    (m) =>
      m.userId !== user.id &&
      !owners.includes(m.userId) &&
      (!de || de === m.userId),
  );

  return (
    <>
      <Header />

      {owners.length > 1 && (
        <nav
          className="rise mt-3 flex gap-1.5 overflow-x-auto"
          aria-label="De quem"
          style={{ "--d": "30ms" } as React.CSSProperties}
        >
          {[null, ...owners].map((id) => {
            const active = de === id;
            return (
              <Link
                key={id ?? "todos"}
                href={id ? `/cartoes?de=${id}` : "/cartoes"}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={`press shrink-0 rounded-full px-4 py-2 text-[13px] font-medium transition ${active ? "bg-ink font-semibold text-paper" : "bg-veil/[0.06] text-muted"}`}
              >
                {id ? who(id) : "Todos"}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Os dois números, separados (nunca somados) */}
      <div
        className="rise mt-4 grid grid-cols-2 gap-2.5"
        style={{ "--d": "50ms" } as React.CSSProperties}
      >
        <div className="rounded-[20px] border border-veil/[0.07] bg-veil/[0.05] p-3.5">
          <p className="text-xs text-soft">Dinheiro em conta</p>
          {s.hasCash ? (
            <AnimatedMoney
              cents={s.cashCents}
              className="money mt-1.5 block truncate text-[22px] font-semibold leading-none"
            />
          ) : (
            <p className="mt-1.5 text-[22px] font-semibold leading-none text-muted">
              —
            </p>
          )}
        </div>
        <div className="rounded-[20px] border border-veil/[0.07] bg-veil/[0.05] p-3.5">
          <p className="text-xs text-soft">Limite livre</p>
          {s.hasLimit ? (
            <AnimatedMoney
              cents={s.freeLimitCents}
              className={`money mt-1.5 block truncate text-[22px] font-semibold leading-none ${lowLimit ? "text-soon-ink" : ""}`}
            />
          ) : (
            <p className="mt-1.5 text-[22px] font-semibold leading-none text-muted">
              —
            </p>
          )}
        </div>
      </div>
      {dataAt && (
        <p className="mt-2 px-1 text-xs text-muted">
          Dados do banco de {syncedLabel(dataAt, today)}
        </p>
      )}

      {/* Pra comprar hoje */}
      {best ? (
        <Link
          href={`/cartoes/${best.card.id}`}
          className="press rise mt-4 flex items-center gap-3 rounded-[18px] border border-veil/[0.07] bg-veil/[0.04] px-3.5 py-3"
          style={{ "--d": "70ms" } as React.CSSProperties}
        >
          <CartIcon />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold">
              Pra comprar hoje
            </span>
            <span className="mt-0.5 block truncate text-xs text-soft">
              {best.card.institution}
              {showOwner ? ` de ${who(best.card.ownerId)}` : ""} · paga só em{" "}
              {shortDate(best.cycle.dueOn)} · até{" "}
              <span className="money">
                {formatBRL(best.card.availableLimitCents ?? 0)}
              </span>
            </span>
          </span>
          <span className="text-muted">›</span>
        </Link>
      ) : missingClose ? (
        <Link
          href={`/cartoes/${missingClose.id}`}
          className="press rise mt-4 flex items-center gap-3 rounded-[18px] border border-dashed border-veil/[0.14] px-3.5 py-3"
          style={{ "--d": "70ms" } as React.CSSProperties}
        >
          <CartIcon />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold">
              Qual cartão usar hoje?
            </span>
            <span className="mt-0.5 block text-xs text-soft">
              Diga em que dia o cartão {missingClose.institution} fecha
            </span>
          </span>
          <span className="text-muted">›</span>
        </Link>
      ) : null}

      {s.cards.length > 0 && (
        <ul className="stagger mt-4 space-y-3">
          {s.cards.map((c) => (
            <CardItem
              key={c.id}
              card={c}
              owner={showOwner ? who(c.ownerId) : null}
              today={today}
              txs={txs}
            />
          ))}
        </ul>
      )}

      {notConnected.map((m) => (
        <div
          key={m.userId}
          className="mt-3 flex items-center gap-3 rounded-[22px] border-[1.5px] border-dashed border-veil/[0.14] p-4"
        >
          <span
            aria-hidden="true"
            className="h-7 w-10 shrink-0 rounded-[7px] border-[1.5px] border-veil/20"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              Cartões de {firstName(m.name)}
            </span>
            <span className="mt-0.5 block text-xs text-muted">
              Conecta pelo próprio login, aqui na aba Cartões
            </span>
          </span>
        </div>
      ))}

      {s.banks.length > 0 && (
        <section className="mt-7">
          <h2 className="mb-2 px-1 text-[17px] font-semibold">Contas</h2>
          <ul className="divide-y divide-veil/[0.06] overflow-hidden rounded-[20px] border border-veil/[0.07] bg-veil/[0.04]">
            {s.banks.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: cardTheme(b.brandColor).dot }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">
                    {b.institution}
                  </span>
                  {showOwner && (
                    <span className="block text-xs text-muted">
                      {who(b.ownerId)}
                    </span>
                  )}
                </span>
                <span className="money shrink-0 text-[15px] font-semibold">
                  {b.balanceCents === null ? "—" : formatBRL(b.balanceCents)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-7">
        <h2 className="mb-2 px-1 text-[17px] font-semibold">Últimos gastos</h2>
        {recent.length ? (
          <ul className="space-y-1">
            {recent.map((t) => (
              <TxRow
                key={t.id}
                tx={t}
                account={byId.get(t.accountId)}
                owner={showOwner ? who(t.ownerId) : null}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] px-4 py-5 text-sm text-muted">
            Nenhum gasto nos últimos dois meses.
          </p>
        )}
      </section>

      {/* Conexão de quem está logado: cada um conecta os próprios bancos */}
      <section className="mt-7 rounded-[22px] border border-veil/[0.07] bg-veil/[0.04] p-4">
        {status ? (
          <>
            <p className="font-semibold">Seus bancos</p>
            <p className="mt-0.5 text-sm text-muted">
              {dataAt
                ? `O banco mandou os dados ${syncedLabel(dataAt, today)}`
                : "Ainda sem dados do banco"}
            </p>
            <p className="mt-2 text-xs text-muted">
              O MeuPluggy busca no banco cerca de uma vez por dia. O app confere
              a cada hora e mostra assim que chegar.
            </p>
            {error && (
              <p className="mt-3 rounded-[14px] bg-late-soft px-3.5 py-2.5 text-sm text-late-ink">
                {error}
              </p>
            )}
            <SyncControls />
            <details
              className="group mt-4"
              open={
                status.last_error === "credenciais_invalidas" ||
                status.last_error === "sem_conexoes"
              }
            >
              <summary className="cursor-pointer list-none text-sm font-medium text-muted group-open:mb-4">
                Trocar chaves ou conexões ›
              </summary>
              <ConnectForm again />
            </details>
          </>
        ) : (
          <details className="group">
            <summary className="cursor-pointer list-none">
              <span className="block font-semibold">Conectar meus bancos</span>
              <span className="mt-0.5 block text-sm text-muted">
                Cada pessoa conecta os próprios bancos, no próprio login.
              </span>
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
    <div className="rise flex items-center justify-between gap-3">
      <h1 className="text-3xl font-semibold tracking-tight">Cartões</h1>
      <HideValuesToggle />
    </div>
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
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-veil/10 text-xs font-semibold">
            {i + 1}
          </span>
          <span className="pt-0.5 text-soft">{t}</span>
        </li>
      ))}
    </ol>
  );
}

function CardItem({
  card,
  owner,
  today,
  txs,
}: {
  card: CardView;
  owner: string | null;
  today: string;
  txs: BankTx[];
}) {
  const cycle = cardCycle(card, today);
  const bill = currentBill(card, txs, cycle);
  return (
    <li>
      <Link
        href={`/cartoes/${card.id}`}
        className="press block rounded-[26px] border border-veil/[0.07] bg-card p-2"
      >
        <CardFace card={card} owner={owner} />
        <div className="grid grid-cols-2 gap-2 px-2.5 pb-1.5 pt-3">
          <span className="min-w-0">
            <span className="block text-[11px] text-muted">
              {cycle
                ? `Fatura atual · fecha ${shortDate(cycle.closesOn)}`
                : "Saldo do cartão no banco"}
            </span>
            <span className="money mt-0.5 block text-base font-semibold">
              {bill.cents === null ? "—" : formatBRL(bill.cents)}
            </span>
          </span>
          <span className="min-w-0 text-right">
            <LastBill card={card} txs={txs} today={today} />
          </span>
        </div>
      </Link>
    </li>
  );
}
