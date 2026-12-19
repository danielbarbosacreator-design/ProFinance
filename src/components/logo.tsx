export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <rect x="0.5" y="0.5" width="31" height="31" rx="9" fill="#0a0a0b" stroke="#2a2a2e" />
        <circle cx="13" cy="16" r="6.5" fill="none" stroke="#f4f4f3" strokeWidth="2.4" />
        <circle cx="19" cy="16" r="6.5" fill="none" stroke="#7c7c82" strokeWidth="2.4" />
      </svg>
      ProFinance
    </span>
  );
}
