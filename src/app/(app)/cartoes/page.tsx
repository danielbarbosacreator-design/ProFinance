import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { HideValuesToggle } from "@/components/hide-values-toggle";
import { AnimatedMoney } from "@/components/motion/animated-money";
import { PageTransition } from "@/components/motion/page-transition";
import { getHousehold, requireUser } from "@/lib/data";
import { shortDate, todayISO } from "@/lib/dates";
import { getBankAccounts } from "@/lib/finance/bank-data";
import {
  bankSummary,
  bestCardToday,
  ageText,
  billUpdateDue,
  cardCycle,
  cardTheme,
  limitFresh,
} from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { CartIcon, firstName, updatedLabel } from "./parts";
import { sameBank } from "@/lib/finance/bank-colors";
import { PrintGuide } from "./print-guide";
import { Wallet, type WalletBill, type WalletItem } from "./wallet";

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
  // Só sugere onde comprar com limite recente (limite muda a cada compra).
  const best = bestCardToday(
    s.cards.filter((c) => limitFresh(c, today)),
    today,
  );
  const oldest = (xs: (string | null)[]) =>
    xs.filter((x): x is string => !!x).sort()[0] ?? null;
  const limitAge = ageText(
    oldest(
      s.cards
        .filter((c) => c.availableLimitCents !== null)
        .map((c) => c.limitAt),
    ),
    today,
  );
  const cashAge = ageText(
    oldest(
      s.banks
        .filter((b) => b.showBalance && b.balanceCents !== null)
        .map((b) => b.dataAt),
    ),
    today,
  );
  const toUpdate = s.cards.filter(
    (c) => c.billCents !== null && billUpdateDue(c, today).due,
  );

  // Faturas de cada cartão (as que entraram pelo cartão), mais recentes primeiro.
  const supabase = await createClient();
  const { data: billRows } = await supabase
    .from("bills")
    .select("source_key, due_date, amount_cents, status, reference_month")
    .like("source_key", "card:%")
    .neq("status", "canceled")
    .order("reference_month", { ascending: false })
    .limit(300);
  const billsOf = new Map<string, WalletBill[]>();
  for (const b of billRows ?? []) {
    const cardId = String(b.source_key).split(":")[1];
    const list = billsOf.get(cardId) ?? [];
    if (list.length < 12)
      list.push({
        month: String(b.reference_month).slice(0, 7),
        dueDate: (b.due_date as string | null) ?? null,
        amountCents: b.amount_cents === null ? null : Number(b.amount_cents),
        status: String(b.status),
      });
    billsOf.set(cardId, list);
  }
  // Conta e cartão do mesmo banco e da mesma pessoa viram um cartão só na carteira.
  const paired = new Map<string, (typeof s.banks)[number]>();
  for (const c of s.cards) {
    const acc = s.banks.find(
      (b) =>
        b.ownerId === c.ownerId &&
        sameBank(b.institution, c.institution) &&
        ![...paired.values()].some((p) => p.id === b.id),
    );
    if (acc) paired.set(c.id, acc);
  }
  const pairedIds = new Set([...paired.values()].map((b) => b.id));
  const items: WalletItem[] = [
    ...s.cards.map((c) => {
      const cycle = cardCycle(c, today);
      const upd = billUpdateDue(c, today);
      const acc = paired.get(c.id);
      return {
        kind: "credit" as const,
        id: c.id,
        card: c,
        owner: showOwner ? who(c.ownerId) : null,
        limitAge:
          c.availableLimitCents === null ? null : ageText(c.limitAt, today),
        closesOn: cycle?.closesOn ?? null,
        dueOn: cycle?.dueOn ?? null,
        updateDue: c.billCents !== null && upd.due,
        closedOn: upd.closedOn,
        updated: updatedLabel(c.dataAt, today),
        bills: billsOf.get(c.id) ?? [],
        account: acc
          ? {
              id: acc.id,
              shown: acc.showBalance,
              balanceCents: acc.balanceCents,
              age: ageText(acc.dataAt, today),
              updated: updatedLabel(acc.dataAt, today),
            }
          : null,
      };
    }),
    ...s.banks
      .filter((b) => !pairedIds.has(b.id))
      .map((b) => ({
        kind: "bank" as const,
        id: b.id,
        institution: b.institution,
        brandColor: b.brandColor,
        owner: showOwner ? who(b.ownerId) : null,
        balanceCents: b.balanceCents,
        shown: b.showBalance,
        balanceAge: ageText(b.dataAt, today),
        updated: updatedLabel(b.dataAt, today),
      })),
  ];

  return (
    <>
      {(sp.ok === "conta" || sp.ok === "print") && (
        <p className="pop-in mb-3 rounded-2xl bg-paid-soft px-4 py-3 text-sm font-medium text-paid-ink">
          {sp.ok === "print" ? "Salvo." : "Conta salva."}
        </p>
      )}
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
                  className={`money mt-1.5 block truncate text-[22px] font-semibold leading-none ${s.cashCents < 0 ? "text-late-ink" : ""}`}
                />
              ) : (
                <p className="mt-1.5 text-[22px] font-semibold leading-none text-muted">
                  —
                </p>
              )}
              {cashAge && (
                <p className="mt-1.5 text-[11px] text-soon-ink">{cashAge}</p>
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
              {limitAge && (
                <p className="mt-1.5 text-[11px] text-soon-ink">{limitAge}</p>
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

          <Wallet items={items} />
          <p className="mt-6 text-center text-xs text-muted">
            Para adicionar ou atualizar, toque no + e mande os prints.
          </p>
        </>
      )}
    </>
  );
}

function Welcome() {
  return (
    <section className="rise mt-5 rounded-[26px] border border-veil/[0.07] bg-veil/[0.04] p-5">
      <h2 className="text-[20px] font-semibold leading-snug">
        Seus cartões e contas, sem dar acesso ao banco
      </h2>
      <div className="mt-4">
        <PrintGuide compact />
      </div>
      <Link
        href="/cartoes/print"
        className="press mt-5 flex w-full items-center justify-center rounded-xl bg-brand py-3.5 text-[15px] font-semibold text-on-brand"
      >
        Mandar prints
      </Link>
      <Link
        href="/cartoes/print?manual=1"
        className="mt-3 block text-center text-sm text-muted"
      >
        Preencher sem print
      </Link>
    </section>
  );
}
