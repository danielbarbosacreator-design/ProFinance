"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";

const ITEMS = [
  { href: "/painel", label: "Início", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10", back: true },
  { href: "/contas/nova?tipo=receber", label: "Lançar entrada", icon: "M12 4v14m0 0l-6-6m6 6l6-6M5 20h14" },
  { href: "/contas/nova?tipo=pagar", label: "Lançar conta", icon: "M12 20V6m0 0l-6 6m6-6l6 6M5 4h14" },
  { href: "/ajustes", label: "Ajustes", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zm7.4-3a7.4 7.4 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 00-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 000 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 002 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Menu lateral: abre deslizando da esquerda, com poucos itens. */
export function AppMenu({ signOut }: { signOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir menu"
        aria-expanded={open}
        className="press -ml-2 flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-card"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      </button>

      <div
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        aria-hidden="true"
      />
      <nav
        aria-label="Menu"
        inert={!open}
        className={`fixed inset-y-0 left-0 z-50 flex w-[82%] max-w-xs flex-col border-r border-line bg-card px-4 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))] shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-2">
          <Logo />
          <button type="button" onClick={() => setOpen(false)} aria-label="Fechar menu" className="press flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink">
            ✕
          </button>
        </div>

        <ul className="mt-8 space-y-1">
          {ITEMS.map((i, n) => (
            <li
              key={i.href}
              className={open ? "rise" : "opacity-0"}
              style={{ "--d": `${80 + n * 40}ms` } as React.CSSProperties}
            >
              <Link
                href={i.href}
                transitionTypes={[i.back ? "nav-back" : "nav-forward"]}
                onClick={() => setOpen(false)}
                className="press flex items-center gap-3 rounded-2xl px-3 py-3.5 text-[15px] font-medium hover:bg-field"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-field text-brand">
                  <Icon d={i.icon} />
                </span>
                {i.label}
              </Link>
            </li>
          ))}
        </ul>

        <form action={signOut} className="mt-auto">
          <button className="press flex w-full items-center gap-3 rounded-2xl px-3 py-3.5 text-[15px] font-medium text-muted hover:bg-field hover:text-coral">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-field">
              <Icon d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10" />
            </span>
            Sair
          </button>
        </form>
      </nav>
    </>
  );
}
