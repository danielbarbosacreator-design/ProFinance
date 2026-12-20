"use client";

/** Olho: esconde ou mostra os valores do app. Fica salvo neste aparelho. */
export function HideValuesToggle() {
  function toggle() {
    const root = document.documentElement;
    const hide = !("hideValues" in root.dataset);
    if (hide) root.dataset.hideValues = "";
    else delete root.dataset.hideValues;
    try {
      localStorage.setItem("pf-hide", hide ? "1" : "0");
    } catch {}
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Esconder ou mostrar os valores"
      title="Esconder ou mostrar os valores"
      className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-veil/[0.08] bg-veil/[0.05] text-ink hover:bg-veil/[0.08]"
    >
      <svg
        className="eye-on"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <svg
        className="eye-off"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M10.6 5.6A9.8 9.8 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16.6 16.6 0 01-2.7 3.5M6.6 6.6C3.9 8.3 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9.4 9.4 0 005.4-1.6" />
        <path d="M9.9 9.9a3 3 0 004.2 4.2M3 3l18 18" />
      </svg>
    </button>
  );
}
