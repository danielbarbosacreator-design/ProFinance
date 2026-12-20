import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CardFace } from "@/components/finance/bank-card";
import { HideValuesToggle } from "@/components/hide-values-toggle";
import { AnimatedMoney } from "@/components/motion/animated-money";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { getBankAccounts } from "@/lib/finance/bank-data";
import {
  bankSummary,
  bestCardToday,
  billUpdateDue,
  cardTheme,
  type CardView,
} from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";
import { CartIcon, firstName, updatedLabel } from "./parts";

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
  const all = await getBankAccounts();
  const owners = [...new Set(all.map((a) => a.ownerId))];
  const accounts = de ? all.filter((a) => a.ownerId === de) : all;
  const showOwner = household.members.length > 1 && !de;
  const who = (id: string) => names.get(id) ?? "";

  const s = bankSummary(accounts);
  const totalLimit = s.cards.reduce((t, c) => t + (c.creditLimitCents ?? 0), 0);
  const lowLimit =
    s.hasLimit && totalLimit > 0 && s.freeLimitCents < totalLimit * 0.2;
  const best = bestCardToday(s.cards, today);
  const toUpdate = s.cards.filter(
    (c) => c.billCents !== null && billUpdateDue(c, today).due,
  );

  return (
    <>
      <div className="rise flex items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Cartões</h1>
        <HideValuesToggle />
      </div>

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

      {all.length === 0 ? (
        <Welcome />
      ) : (
        <>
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

          {toUpdate.map((c) => (
            <Link
              key={c.id}
              href={`/cartoes/${c.id}/atualizar`}
              className="press rise mt-3 flex items-center gap-3 rounded-[18px] border border-soon/40 bg-soon-soft px-3.5 py-3"
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: cardTheme(c.brandColor).dot }}
              />
              <span className="min-w-0 flex-1 text-[13px] text-soon-ink">
                <span className="font-semibold">
                  {c.institution}
                  {showOwner ? ` de ${who(c.ownerId)}` : ""} fechou
                </span>
                {billUpdateDue(c, today).closedOn
                  ? ` em ${shortDate(billUpdateDue(c, today).closedOn!)}`
                  : ""}
                . Atualize a fatura.
              </span>
              <span className="text-soon-ink">›</span>
            </Link>
          ))}

          {best && (
            <div
              className="rise mt-3 flex items-center gap-3 rounded-[18px] border border-veil/[0.07] bg-veil/[0.04] px-3.5 py-3"
              style={{ "--d": "70ms" } as React.CSSProperties}
            >
              <CartIcon />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold">
                  Pra comprar hoje
                </span>
                <span className="mt-0.5 block truncate text-xs text-soft">
                  {best.card.institution}
                  {showOwner ? ` de ${who(best.card.ownerId)}` : ""} · paga só
                  em {shortDate(best.cycle.dueOn)} · até{" "}
                  <span className="money">
                    {formatBRL(best.card.availableLimitCents ?? 0)}
                  </span>
                </span>
              </span>
            </div>
          )}

          {s.cards.length > 0 && (
            <ul className="stagger mt-4 space-y-3">
              {s.cards.map((c) => (
                <CardItem
                  key={c.id}
                  card={c}
                  owner={showOwner ? who(c.ownerId) : null}
                  today={today}
                />
              ))}
            </ul>
          )}

          {s.banks.length > 0 && (
            <section className="mt-7">
              <h2 className="mb-2 px-1 text-[17px] font-semibold">Contas</h2>
              <ul className="divide-y divide-veil/[0.06] overflow-hidden rounded-[20px] border border-veil/[0.07] bg-veil/[0.04]">
                {s.banks.map((b) => (
                  <li key={b.id}>
                    <Link
                      href={`/cartoes/${b.id}`}
                      className="flex items-center gap-3 px-4 py-3"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: cardTheme(b.brandColor).dot }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">
                          {b.institution}
                        </span>
                        <span className="block text-xs text-muted">
                          {showOwner ? `${who(b.ownerId)} · ` : ""}
                          {updatedLabel(b.dataAt, today).replace(
                            "atualizada",
                            "atualizado",
                          )}
                        </span>
                      </span>
                      <span className="money shrink-0 text-[15px] font-semibold">
                        {b.balanceCents === null
                          ? "—"
                          : formatBRL(b.balanceCents)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <AddLink href="/cartoes/novo">Adicionar cartão</AddLink>
            <AddLink href="/cartoes/novo?tipo=conta">Adicionar conta</AddLink>
          </div>
        </>
      )}
    </>
  );
}

function Welcome() {
  return (
    <section className="rise mt-5 rounded-[26px] border border-veil/[0.07] bg-veil/[0.04] p-5">
      <h2 className="text-[20px] font-semibold leading-snug">
        Seus cartões, sem dar acesso ao banco
      </h2>
      <p className="mt-2 text-sm text-soft">
        Cadastre o cartão com o limite e os dias de fechamento e vencimento.
        Depois, uma vez por mês, mande o print ou o PDF da fatura: ela entra no
        Início como conta a pagar.
      </p>
      <Link
        href="/cartoes/novo"
        className="press mt-4 flex w-full items-center justify-center rounded-xl bg-brand py-3.5 text-[15px] font-semibold text-on-brand"
      >
        Adicionar cartão
      </Link>
      <Link
        href="/cartoes/novo?tipo=conta"
        className="mt-3 block text-center text-sm font-medium text-soft"
      >
        Adicionar conta (saldo)
      </Link>
    </section>
  );
}

function AddLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="press flex items-center justify-center gap-1.5 rounded-[18px] border border-dashed border-veil/[0.16] py-3 text-sm font-medium text-soft"
    >
      <span aria-hidden="true">+</span> {children}
    </Link>
  );
}

function CardItem({
  card,
  owner,
  today,
}: {
  card: CardView;
  owner: string | null;
  today: string;
}) {
  const due = card.billDueDate;
  return (
    <li className="rounded-[26px] border border-veil/[0.07] bg-veil/[0.04] p-2.5">
      <Link href={`/cartoes/${card.id}`} className="press block">
        <CardFace card={card} owner={owner} />
        <span className="flex items-end justify-between gap-3 px-2 pb-1 pt-3">
          <span className="min-w-0">
            <span className="block text-[11px] text-muted">
              {due
                ? `Fatura · ${due < today ? "venceu" : "vence"} ${shortDate(due)}`
                : "Fatura"}
            </span>
            <span className="money mt-0.5 block text-base font-semibold">
              {card.billCents === null ? "—" : formatBRL(card.billCents)}
            </span>
          </span>
          <span className="shrink-0 text-right text-[11px] text-muted">
            {updatedLabel(card.dataAt, today)}
          </span>
        </span>
      </Link>
    </li>
  );
}
