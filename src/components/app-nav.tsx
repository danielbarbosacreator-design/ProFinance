"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const ITEMS = [
  { href: "/painel", label: "Início", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/contas", label: "Contas", icon: "M7 3h10l2 3v15l-3-2-2 2-2-2-2 2-2-2-3 2V6zM9 9h6M9 13h6" },
  { href: "/negocio", label: "Negócio", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/projecao", label: "Projeção", icon: "M3 17l6-6 4 4 8-8M15 7h6v6" },
  { href: "/casal", label: "Casal", icon: "M9 12a4 4 0 100-8 4 4 0 000 8zm7 0a3 3 0 100-6M2 21c0-4 3-6 7-6s7 2 7 6m2-5c2 .5 4 2 4 5" },
];

/** Mantém ?amb= e ?mes= ao trocar de tela. */
function useCarry() {
  const sp = useSearchParams();
  const keep = new URLSearchParams();
  for (const k of ["amb", "mes"]) {
    const v = sp.get(k);
    if (v) keep.set(k, v);
  }
  const qs = keep.toString();
  return (href: string) => (qs && href !== "/casal" ? `${href}?${qs}` : href);
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function DesktopNav() {
  const path = usePathname();
  const carry = useCarry();
  return (
    <nav className="hidden items-center gap-1 lg:flex">
      {ITEMS.map((i) => {
        const active = path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={carry(i.href)}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-field text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav() {
  const path = usePathname();
  const carry = useCarry();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map((i) => {
          const active = path.startsWith(i.href);
          return (
            <li key={i.href}>
              <Link
                href={carry(i.href)}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${active ? "text-brand" : "text-muted"}`}
              >
                <Icon d={i.icon} />
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
