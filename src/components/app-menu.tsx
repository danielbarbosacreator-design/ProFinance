"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

type Panel = null | "add";

const MENU = [
  {
    href: "/painel",
    label: "Início",
    icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10",
    back: true,
  },
  {
    href: "/contas/nova?tipo=receber",
    label: "Lançar entrada",
    icon: "M12 5v14m0 0l-6-6m6 6l6-6",
  },
  {
    href: "/contas/nova?tipo=pagar",
    label: "Lançar conta",
    icon: "M12 19V5m0 0l-6 6m6-6l6 6",
  },
  {
    href: "/ajustes",
    label: "Ajustes",
    icon: "M12 15a3 3 0 100-6 3 3 0 000 6zm7-3a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 000 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  },
];

const IMPORTS = [
  {
    tipo: "print",
    label: "Print ou foto",
    hint: "Notas, lista, papel",
    icon: "M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM21 16l-5-5-8 8M9 10.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z",
  },
  {
    tipo: "planilha",
    label: "Planilha",
    hint: "Excel ou Google Sheets",
    icon: "M3 7a3 3 0 013-3h12a3 3 0 013 3v10a3 3 0 01-3 3H6a3 3 0 01-3-3zM3 10h18M9 10v10",
  },
  {
    tipo: "extrato",
    label: "Extrato do banco",
    hint: "Arquivo OFX ou CSV",
    icon: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  },
];

function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const tabClass = (on: boolean) =>
  `press flex w-16 flex-col items-center gap-1 text-[11px] transition-colors ${on ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"}`;

function ActiveTab({
  href,
  children,
}: {
  href: string;
  children: (active: boolean) => React.ReactNode;
}) {
  const path = usePathname();
  return <>{children(path === href || path.startsWith(`${href}/`))}</>;
}

function HomeTab({
  onClick,
  active,
}: {
  onClick: (e: React.MouseEvent) => void;
  active: boolean;
}) {
  return (
    <Link
      href="/painel"
      onClick={onClick}
      transitionTypes={["nav-back"]}
      aria-current={active ? "page" : undefined}
      className={tabClass(active)}
    >
      <Icon d={MENU[0].icon} size={22} />
      Início
    </Link>
  );
}

function CardsTab({ active }: { active: boolean }) {
  return (
    <Link
      href="/cartoes"
      transitionTypes={["nav-forward"]}
      aria-current={active ? "page" : undefined}
      className={tabClass(active)}
    >
      <Icon
        d="M3 7.5A2.5 2.5 0 015.5 5h13A2.5 2.5 0 0121 7.5v9a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 16.5zM3 10h18M7 15h3"
        size={22}
      />
      Cartões
    </Link>
  );
}

/** Barra flutuante de baixo (Início, +, Cartões) e a folha do "+". Ajustes e Sair ficam na foto, no topo do Início. */
export function AppMenu() {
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
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-44 bg-gradient-to-t from-paper from-50% to-transparent"
      />

      {/* Barra de baixo */}
      <nav
        aria-label="Navegação"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex h-[68px] items-center justify-between rounded-[34px] border border-veil/10 bg-bar px-6 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)]">
          <Suspense fallback={<HomeTab onClick={onHome} active={false} />}>
            <ActiveTab href="/painel">
              {(on) => <HomeTab onClick={onHome} active={on} />}
            </ActiveTab>
          </Suspense>
          <button
            type="button"
            onClick={() => setPanel("add")}
            aria-label="Adicionar"
            aria-expanded={panel === "add"}
            className="press -mt-8 flex h-[62px] w-[62px] items-center justify-center rounded-full border-[5px] border-paper bg-ink text-paper shadow-[0_10px_24px_-8px_var(--plus-glow)]"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <Suspense fallback={<CardsTab active={false} />}>
            <ActiveTab href="/cartoes">
              {(on) => <CardsTab active={on} />}
            </ActiveTab>
          </Suspense>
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
          panel === "add"
            ? "visible translate-y-0"
            : "invisible translate-y-full"
        }`}
      >
        <div
          aria-hidden="true"
          className="mx-auto h-[5px] w-10 rounded-full bg-veil/20"
        />
        <Suspense fallback={<MainSheet close={close} />}>
          <SheetBody close={close} />
        </Suspense>
        <button
          type="button"
          onClick={close}
          className="press mt-4 h-[52px] w-full rounded-[18px] bg-veil/[0.06] font-medium text-muted"
        >
          Cancelar
        </button>
      </section>
    </>
  );
}

/** O "+" muda com a aba: em Cartões, mandar print do cartão/conta ou o PDF; nas outras, lançar e importar. */
function SheetBody({ close }: { close: () => void }) {
  const path = usePathname();
  return path.startsWith("/cartoes") ? (
    <CardsSheet close={close} />
  ) : (
    <MainSheet close={close} />
  );
}

function MainSheet({ close }: { close: () => void }) {
  return (
    <>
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
      <Link
        href="/importar?tipo=voz"
        transitionTypes={["nav-forward"]}
        onClick={close}
        className="press mt-2.5 flex items-center gap-3 rounded-[22px] border border-veil/10 bg-veil/5 p-3.5"
      >
        <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-veil/10">
          <Icon
            d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3"
            size={18}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Falar</span>
          <span className="block text-xs text-muted">
            &quot;Conta de luz 238 reais dia 10&quot;
          </span>
        </span>
        <span className="text-muted" aria-hidden="true">
          ›
        </span>
      </Link>
      <p className="mt-5 px-1 text-[13px] font-medium text-muted">Importar</p>
      <ul className="mt-2 space-y-2">
        {IMPORTS.map((i) => (
          <li key={i.tipo}>
            <Link
              href={`/importar?tipo=${i.tipo}`}
              transitionTypes={["nav-forward"]}
              onClick={close}
              className="press flex items-center gap-3 rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] p-3.5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-veil/[0.08]">
                <Icon d={i.icon} size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.label}</span>
                <span className="block text-xs text-muted">{i.hint}</span>
              </span>
              <span className="text-muted" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function CardsSheet({ close }: { close: () => void }) {
  return (
    <>
      <h2 className="mt-4 text-xl font-semibold">Cartões e contas</h2>
      <Link
        href="/cartoes/print"
        transitionTypes={["nav-forward"]}
        onClick={close}
        className="press mt-4 flex items-center gap-3 rounded-[22px] bg-ink p-4 text-paper"
      >
        <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-paper/15">
          <Icon
            d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM21 16l-5-5-8 8M9 10.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z"
            size={19}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Mandar print</span>
          <span className="block text-xs text-paper/70">
            Da tela do cartão ou da conta no app do banco
          </span>
        </span>
      </Link>
      <Link
        href="/cartoes/print"
        transitionTypes={["nav-forward"]}
        onClick={close}
        className="press mt-2.5 flex items-center gap-3 rounded-[22px] border border-veil/10 bg-veil/5 p-4"
      >
        <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-veil/10">
          <Icon d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Fatura ou extrato em PDF</span>
          <span className="block text-xs text-muted">
            O PDF que o banco manda
          </span>
        </span>
      </Link>
      <Link
        href="/cartoes/print?manual=1"
        onClick={close}
        className="mt-4 block text-center text-sm text-muted"
      >
        Preencher sem print
      </Link>
    </>
  );
}
