import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { getHousehold, getMyIncome, requireUser } from "@/lib/data";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Ajustes" };

export default function SettingsPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-16 pt-6">
      <Link href="/painel" className="text-sm font-medium text-brand">
        ← Painel
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Ajustes</h1>
      <Suspense fallback={<div className="mt-6 h-80 animate-pulse rounded-2xl bg-line/50" />}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const user = await requireUser();
  const [household, income] = await Promise.all([getHousehold(user.id), getMyIncome()]);
  const me = household?.members.find((m) => m.userId === user.id);

  return (
    <Card className="mt-6">
      <SettingsForm
        displayName={me?.name ?? user.email.split("@")[0]}
        income={income ? (income / 100).toFixed(2).replace(".", ",") : ""}
        defaultSplit={household?.defaultSplit ?? "equal"}
        hasHousehold={Boolean(household)}
      />
    </Card>
  );
}
