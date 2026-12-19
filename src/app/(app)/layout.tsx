import Link from "next/link";
import { Suspense } from "react";
import { DesktopNav, MobileNav } from "@/components/app-nav";
import { Logo } from "@/components/logo";
import { signOut } from "./casal/actions";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/painel">
            <Logo />
          </Link>
          <Suspense>
            <DesktopNav />
          </Suspense>
          <div className="flex items-center gap-1 text-sm">
            <Link href="/ajustes" className="rounded-lg px-3 py-2 text-muted hover:bg-white hover:text-ink">
              Ajustes
            </Link>
            <form action={signOut}>
              <button className="rounded-lg px-3 py-2 text-muted hover:bg-white hover:text-ink">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-5 sm:px-6 lg:pb-12">{children}</main>
      <Suspense>
        <MobileNav />
      </Suspense>
    </div>
  );
}
