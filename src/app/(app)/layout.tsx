import { AppMenu } from "@/components/app-menu";
import { ToastProvider } from "@/components/toast";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { signOut } from "./session-actions";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
    <div className="min-h-dvh">
      <main className="mx-auto w-full max-w-5xl px-4 pb-44 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">{children}</main>
      <AppMenu signOut={signOut} />
      <PullToRefresh />
    </div>
    </ToastProvider>
  );
}
