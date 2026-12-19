import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Card, SubmitButton } from "@/components/ui";
import { getHousehold, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { createInvite } from "./actions";
import { CreateHouseholdForm } from "./create-household-form";
import { InviteLink } from "./invite-link";

export const metadata: Metadata = { title: "Começar" };

export default function OnboardingPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 pb-10 pt-8">
      <Logo className="text-lg" />
      <Suspense fallback={<p className="mt-16 text-muted">Carregando…</p>}>
        <Onboarding />
      </Suspense>
    </main>
  );
}

async function Onboarding() {
  const user = await requireUser();
  const household = await getHousehold(user.id);

  if (!household) {
    return (
      <div className="mt-12">
        <h1 className="text-3xl font-semibold tracking-tight">Vamos criar seu espaço</h1>
        <p className="mt-2 text-muted">Se quiser, depois você convida alguém para acompanhar junto: cônjuge, sócio ou quem divide as contas com você.</p>
        <div className="mt-8">
          <CreateHouseholdForm suggestedName={user.email.split("@")[0]} />
        </div>
      </div>
    );
  }

  if (household.members.length >= 2) redirect("/painel");

  const supabase = await createClient();
  const { data: invite } = await supabase
    .from("household_invites")
    .select("token")
    .eq("household_id", household.id)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <div className="mt-12 space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Quer incluir alguém?</h1>
        <p className="mt-2 text-muted">Cônjuge, sócio ou quem divide as contas com você. Vocês veem e editam as mesmas contas. O link vale por 7 dias e só pode ser usado uma vez.</p>
      </div>
      <Card>
        {invite ? (
          <InviteLink token={invite.token} />
        ) : (
          <form action={createInvite}>
            <SubmitButton className="w-full" pendingText="Gerando…">
              Gerar link de convite
            </SubmitButton>
          </form>
        )}
      </Card>
      <Link href="/painel" className="block text-center text-sm font-medium text-brand">
        Agora não, ir para o app →
      </Link>
    </div>
  );
}
