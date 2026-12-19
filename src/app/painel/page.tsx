import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Card } from "@/components/ui";
import { getBalance, getCategories, getHousehold, getTransactions, requireUser } from "@/lib/data";
import { monthLabel, monthRange, todayISO } from "@/lib/dates";
import { signOut } from "./actions";
import { AddTransactionForm } from "./add-transaction-form";
import { BalanceCard, Stat, TransactionRow } from "./dashboard-parts";

export const metadata: Metadata = { title: "Painel" };

export default function DashboardPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-16 pt-6">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/ajustes" className="rounded-lg px-3 py-2 text-muted hover:bg-white hover:text-ink">
            Ajustes
          </Link>
          <form action={signOut}>
            <button className="rounded-lg px-3 py-2 text-muted hover:bg-white hover:text-ink">Sair</button>
          </form>
        </nav>
      </header>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mt-6 space-y-4" aria-busy="true">
      {[120, 96, 320].map((h) => (
        <div key={h} className="animate-pulse rounded-2xl bg-line/50" style={{ height: h }} />
      ))}
    </div>
  );
}

async function Dashboard() {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  if (!household) redirect("/inicio");

  const today = todayISO();
  const { start, end } = monthRange(today);
  const [transactions, balance, categories] = await Promise.all([
    getTransactions(household.id, start, end),
    getBalance(),
    getCategories(),
  ]);

  const me = user.id;
  const partner = household.members.find((m) => m.userId !== me);
  const myNet = balance.find((b) => b.userId === me)?.netCents ?? 0;
  const names = Object.fromEntries(household.members.map((m) => [m.userId, m.userId === me ? "você" : m.name]));

  const expenses = transactions.filter((t) => t.kind === "expense");
  const sharedTotal = expenses.filter((t) => t.visibility === "shared").reduce((s, t) => s + t.amountCents, 0);
  const myShare = expenses.reduce((s, t) => s + (t.splits.find((x) => x.userId === me)?.shareCents ?? 0), 0);
  const myIncome = transactions
    .filter((t) => t.kind === "income" && t.paidBy === me)
    .reduce((s, t) => s + t.amountCents, 0);

  return (
    <div className="mt-6 space-y-4">
      <div>
        <p className="text-sm text-muted">{household.name}</p>
        <h1 className="text-2xl font-semibold capitalize tracking-tight">{monthLabel(today)}</h1>
      </div>

      <BalanceCard householdId={household.id} me={me} partner={partner} myNet={myNet} />

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Gastos do casal" value={sharedTotal} />
        <Stat label="Sua parte" value={myShare} />
        <Stat label="Suas receitas" value={myIncome} tone="brand" />
      </div>

      <Card>
        <h2 className="mb-4 text-base font-semibold">Novo lançamento</h2>
        <AddTransactionForm
          me={me}
          members={household.members}
          categories={categories}
          today={today}
          defaultSplit={household.defaultSplit}
        />
      </Card>

      <Card flush>
        <h2 className="px-5 pb-2 pt-5 text-base font-semibold">Lançamentos do mês</h2>
        {transactions.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-muted">Nada lançado ainda neste mês.</p>
        ) : (
          <ul className="divide-y divide-line">
            {transactions.map((t) => (
              <TransactionRow key={t.id} t={t} me={me} names={names} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
