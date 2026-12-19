import type { Metadata } from "next";
import Link from "next/link";
import { PageTransition } from "@/components/motion/page-transition";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { getHousehold, requireUser } from "@/lib/data";
import { getEnvironments, getGoals } from "@/lib/finance/data";
import { shortDate, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteGoal } from "./actions";
import { BalanceForm, GoalForm, NewEnvironmentForm } from "./finance-settings";
import { SettingsForm } from "./settings-form";
import { AvatarPicker } from "./avatar-picker";
import { ReminderSettings } from "./reminder-settings";

export const metadata: Metadata = { title: "Ajustes" };

export default function SettingsPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <h1 className="text-2xl font-semibold tracking-tight">Ajustes</h1>
        <Suspense fallback={<div className="mt-6 h-80 animate-pulse rounded-2xl bg-line/50" />}>
          <Settings />
        </Suspense>
      </div>
    </PageTransition>
  );
}

async function Settings() {
  const user = await requireUser();
  const household = await getHousehold(user.id);
  const me = household?.members.find((m) => m.userId === user.id);
  const [environments, goals] = household ? await Promise.all([getEnvironments(), getGoals()]) : [[], []];
  const today = todayISO();

  return (
    <div className="mt-6 space-y-6">
      <Card>
        <AvatarPicker url={me?.avatarUrl ?? null} name={me?.name && me.name !== "Sem nome" ? me.name : user.email} />
      </Card>

      <ReminderSettings />

      <Card>
        <h2 className="mb-4 font-semibold">Perfil</h2>
        <SettingsForm
          householdName={household?.name ?? ""}
          displayName={me?.name ?? user.email.split("@")[0]}
          hasHousehold={Boolean(household)}
        />
        {household && household.members.length < 2 && (
          <Link href="/inicio" className="mt-4 block text-sm font-medium text-brand">
            Convidar alguém (cônjuge, sócio…) →
          </Link>
        )}
      </Card>

      {household && (
        <>
          <Card>
            <h2 id="ambientes" className="font-semibold">
              Ambientes e saldo atual
            </h2>
            <p className="mt-1 text-sm text-muted">
              Informe quanto tem em conta em cada ambiente. O saldo disponível é calculado a partir daí com os pagamentos e recebimentos
              registrados. Sem saldo informado, o app não chuta valor.
            </p>
            <div className="divide-y divide-line">
              {environments.map((e) => (
                <BalanceForm key={e.id} env={e} today={today} />
              ))}
            </div>
            <div className="border-t border-line">
              <NewEnvironmentForm />
            </div>
          </Card>

          <Card>
            <h2 id="metas" className="font-semibold">
              Metas de lucro diário
            </h2>
            {goals.length > 0 && (
              <ul className="mt-3 divide-y divide-line text-sm">
                {goals.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      {shortDate(g.startsOn)} a {shortDate(g.endsOn)} ·{" "}
                      <span className="money">
                        {formatBRL(g.dailyMinCents)} / {formatBRL(g.dailyIdealCents)}
                      </span>
                      {g.objective && <span className="block text-xs text-muted">{g.objective}</span>}
                    </span>
                    <form action={deleteGoal.bind(null, g.id)}>
                      <button className="text-xs text-muted hover:text-coral">Excluir</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4">
              <GoalForm environments={environments} today={today} />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
