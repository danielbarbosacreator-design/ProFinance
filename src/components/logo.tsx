/** Símbolo "entra e sai": seta para baixo (entra) e para cima (sai). */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" style={{ fill: "var(--logo-tile)" }} />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3">
        <path d="M11.5 8.5v15m0 0l-4.2-4.2m4.2 4.2l4.2-4.2" style={{ stroke: "var(--logo-a)" }} />
        <path d="M20.5 23.5v-15m0 0l-4.2 4.2m4.2-4.2l4.2 4.2" stroke="#8e8e93" />
      </g>
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <LogoMark />
      <span>
        pro<span className="text-muted">finance</span>
      </span>
    </span>
  );
}
