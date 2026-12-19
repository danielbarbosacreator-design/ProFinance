"use client";

/** Sol/lua: alterna entre o tema escuro (padrão) e o claro. Fica salvo neste aparelho. */
export function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "light" ? "dark" : "light";
    const apply = () => {
      if (next === "light") root.dataset.theme = "light";
      else delete root.dataset.theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "light" ? "#f2f2f0" : "#070708");
    };
    try {
      localStorage.setItem("pf-theme", next);
    } catch {}
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (!reduce && doc.startViewTransition) {
      doc.startViewTransition(apply);
    } else {
      root.classList.add("theme-anim");
      apply();
      window.setTimeout(() => root.classList.remove("theme-anim"), 350);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Alternar tema claro e escuro"
      className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-veil/[0.08] bg-veil/[0.05] text-ink hover:bg-veil/[0.08]"
    >
      <svg className="theme-sun" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
      </svg>
      <svg className="theme-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
      </svg>
    </button>
  );
}
