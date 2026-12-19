import Link from "next/link";
import { AppMenu } from "@/components/app-menu";
import { Logo } from "@/components/logo";
import { signOut } from "./casal/actions";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-2 px-4 sm:px-6">
          <AppMenu signOut={signOut} />
          <Link href="/painel" transitionTypes={["nav-back"]} className="press">
            <Logo />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-12 pt-5 sm:px-6">{children}</main>
    </div>
  );
}
