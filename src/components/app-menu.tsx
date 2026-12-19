"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";

type Panel = null | "menu" | "add";

const MENU = [
  { href: "/painel", label: "Início", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10", back: true },
  { href: "/contas/nova?tipo=receber", label: "Lançar entrada", icon: "M12 5v14m0 0l-6-6m6 6l6-6" },
  { href: "/contas/nova?tipo=pagar", label: "Lançar conta", icon: "M12 19V5m0 0l-6 6m6-6l6 6" },
  {
    href: "/ajustes",
    label: "Ajustes",
    icon: "M12 15a3 3 0 100-6 3 3 0 000 6zm7-3a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 000 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  },
];

const IMPORTS = [
  { label: "Print ou foto", hint: "Notas, extrato, comprovante", icon: "M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM21 16l-5-5-8 8M9 10.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" },
  { label: "Planilha", hint: "Excel ou Google Sheets", icon: "M3 7a3 3 0 013-3h12a3 3 0 013 3v10a3 3 0 01-3 3H6a3 3 0 01-3-3zM3 10h18M9 10v10" },
  { label: "Extrato do banco", hint: "Arquivo OFX ou CSV", icon: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" },
];

function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Barra flutuante de baixo (Início, +, Menu), com a folha do "+" e o menu lateral. */
export function AppMenu({ signOut }: { signOut: () => Promise<void> }) {
  const [panel, setPanel] = useState<Panel>(null);
  const close = () => setPanel(null);

  // Já no Início: tocar em Início sobe a tela e atualiza os dados.
  function onHome(e: React.MouseEvent) {
    if (window.location.pathname !== "/painel") return;
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.dispatchEvent(new Event("pf:refresh"));
  }

  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(null);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [panel]);

  return (
    <>
      {/* Esmaecido atrás da barra: o conteúdo some antes de chegar nela */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-44 bg-gradient-to-t from-paper from-50% to-transparent" />

      {/* Barra de baixo */}
      <nav
        aria-label="Navegação"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex h-[68px] items-center justify-between rounded-[34px] border border-veil/10 bg-bar px-6 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)]">
          <Link href="/painel" onClick={onHome} transitionTypes={["nav-back"]} className="press flex w-16 flex-col items-center gap-1 text-[11px] font-semibold text-ink">
            <Icon d={MENU[0].icon} size={22} />
            Início
          </Link>
          <button
            type="button"
            onClick={() => setPanel("add")}
            aria-label="Adicionar ou importar"
            aria-expanded={panel === "add"}
            className="press -mt-8 flex h-[62px] w-[62px] items-center justify-center rounded-full border-[5px] border-paper bg-ink text-paper shadow-[0_10px_24px_-8px_var(--plus-glow)]"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setPanel("menu")}
            aria-expanded={panel === "menu"}
            className="press flex w-16 flex-col items-center gap-1 text-[11px] font-medium text-muted hover:text-ink"
          >
            <Icon d="M4 8h16M4 16h10" size={22} />
            Menu
          </button>
        </div>
      </nav>

      {/* Fundo escurecido */}
      <div
        onClick={close}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${panel ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />

      {/* Folha do "+" */}
      <section
        aria-label="Adicionar"
        inert={panel !== "add"}
        className={`fixed inset-x-0 bottom-0 z-50 mx-auto max-w-xl rounded-t-[32px] border-t border-veil/10 bg-gradient-to-b from-sheet-from to-sheet-to px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3 transition-[transform,visibility] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
          panel === "add" ? "visible translate-y-0" : "invisible translate-y-full"
        }`}
      >
        <div aria-hidden="true" className="mx-auto h-[5px] w-10 rounded-full bg-veil/20" />
        <h2 className="mt-4 text-xl font-semibold">Adicionar</h2>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Link
            href="/contas/nova?tipo=receber"
            transitionTypes={["nav-forward"]}
            onClick={close}
            className="press flex h-[104px] flex-col justify-between rounded-[22px] bg-ink p-3.5 text-paper"
          >
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-paper/15">
              <Icon d={MENU[1].icon} size={18} />
            </span>
            <span className="font-semibold">Lançar entrada</span>
          </Link>
          <Link
            href="/contas/nova?tipo=pagar"
            transitionTypes={["nav-forward"]}
            onClick={close}
            className="press flex h-[104px] flex-col justify-between rounded-[22px] border border-veil/10 bg-veil/5 p-3.5"
          >
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-veil/10">
              <Icon d={MENU[2].icon} size={18} />
            </span>
            <span className="font-semibold">Lançar conta</span>
          </Link>
        </div>
        <p className="mt-5 text-[13px] text-muted">Importar de uma vez</p>
        <ul className="mt-2.5 space-y-2">
          {IMPORTS.map((i) => (
            <li key={i.label} className="flex items-center gap-3 rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] p-3.5 opacity-60">
              <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[14px] bg-veil/[0.08]">
                <Icon d={i.icon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.label}</span>
                <span className="block text-xs text-muted">{i.hint}</span>
              </span>
              <span className="rounded-full bg-veil/10 px-2.5 py-1 text-[11px] font-medium text-muted">em breve</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={close} className="press mt-4 h-[52px] w-full rounded-[18px] bg-veil/[0.06] font-medium text-muted">
          Cancelar
        </button>
      </section>

      {/* Menu lateral */}
      <nav
        aria-label="Menu"
        inert={panel !== "menu"}
        className={`fixed inset-y-0 left-0 z-50 flex w-[82%] max-w-xs flex-col rounded-r-[32px] border-r border-veil/[0.08] bg-gradient-to-b from-sheet-from to-sheet-to px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] shadow-2xl transition-[transform,visibility] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
          panel === "menu" ? "visible translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-1.5">
          <Logo />
          <button type="button" onClick={close} aria-label="Fechar menu" className="press flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink">
            <Icon d="M6 6l12 12M18 6L6 18" size={18} />
          </button>
        </div>
        <ul className="mt-8 space-y-1">
          {MENU.map((i, n) => (
            <li key={i.href} className={panel === "menu" ? "rise" : "opacity-0"} style={{ "--d": `${80 + n * 40}ms` } as React.CSSProperties}>
              <Link
                href={i.href}
                transitionTypes={[i.back ? "nav-back" : "nav-forward"]}
                onClick={close}
                className="press flex items-center gap-3 rounded-[18px] p-2.5 text-[15px] font-medium hover:bg-field"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-veil/[0.07]">
                  <Icon d={i.icon} size={18} />
                </span>
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
        <form action={signOut} className="mt-auto">
          <button className="press flex w-full items-center gap-3 rounded-[18px] p-2.5 text-[15px] font-medium text-muted hover:bg-field hover:text-ink">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-veil/[0.07]">
              <Icon d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10" size={18} />
            </span>
            Sair
          </button>
        </form>
      </nav>
    </>
  );
}
