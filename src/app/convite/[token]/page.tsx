import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Card } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Convite" };

export default function InvitePage({ params }: PageProps<"/convite/[token]">) {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 pb-10 pt-8">
      <Logo className="text-lg" />
      <Suspense fallback={<p className="mt-16 text-muted">Carregando convite…</p>}>
        <Invite params={params} />
      </Suspense>
    </main>
  );
}

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data: claimsData }, { data: peek }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("peek_invite", { p_token: token }).maybeSingle<{ household_name: string; valid: boolean }>(),
  ]);

  if (!peek?.valid) {
    // Quem já entrou no casal e abre o link de novo vai direto para o app.
    const uid = claimsData?.claims?.sub as string | undefined;
    if (uid) {
      const { data: member } = await supabase.from("household_members").select("household_id").eq("user_id", uid).maybeSingle();
      if (member) {
        return (
          <div className="mt-16">
            <h1 className="text-2xl font-semibold tracking-tight">Você já tem acesso</h1>
            <p className="mt-2 text-muted">Sua conta já está no espaço de vocês. Esse link não é mais necessário.</p>
            <Link href="/painel" className="press mt-6 flex h-14 items-center justify-center rounded-[18px] bg-ink font-semibold text-paper">
              Abrir o ProFinance
            </Link>
          </div>
        );
      }
    }
    return (
      <div className="mt-16">
        <h1 className="text-2xl font-semibold tracking-tight">Convite indisponível</h1>
        <p className="mt-2 text-muted">Esse link já foi usado, expirou ou não existe. Peça um novo para seu par.</p>
        <Link href="/entrar" className="press mt-6 flex h-12 items-center justify-center rounded-[16px] border border-veil/10 bg-veil/[0.05] text-sm font-medium">
          Já tenho acesso · Entrar
        </Link>
      </div>
    );
  }

  const claims = claimsData?.claims;

  return (
    <div className="mt-16 space-y-6">
      <div>
        <p className="text-sm font-medium text-brand">Você foi convidado(a) para</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{peek.household_name}</h1>
        <p className="mt-2 text-muted">Organizem juntos os gastos, as divisões e as metas do casal.</p>
      </div>
      <Card>
        {claims ? (
          <AcceptForm token={token} suggestedName={String(claims.email ?? "").split("@")[0]} />
        ) : (
          <Link
            href={`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`}
            className="inline-flex w-full items-center justify-center rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-on-brand"
          >
            Entrar para aceitar
          </Link>
        )}
      </Card>
    </div>
  );
}
