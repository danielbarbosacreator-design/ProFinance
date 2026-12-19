export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#0e5a4a" />
        <circle cx="13" cy="16" r="6.5" fill="none" stroke="#f6f3ec" strokeWidth="2.4" />
        <circle cx="19" cy="16" r="6.5" fill="none" stroke="#e9a48f" strokeWidth="2.4" />
      </svg>
      ProFinance
    </span>
  );
}
