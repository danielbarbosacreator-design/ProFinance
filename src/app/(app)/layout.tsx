import { AppMenu } from "@/components/app-menu";
import { signOut } from "./casal/actions";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh">
      <main className="mx-auto w-full max-w-5xl px-4 pb-36 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">{children}</main>
      <AppMenu signOut={signOut} />
    </div>
  );
}
