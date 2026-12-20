import { APP_TIME_ZONE } from "@/lib/dates";

// Pedaços usados pela lista de cartões e pelo detalhe de um cartão.

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** "hoje", "ontem", "há 5 dias" desde a última vez que a pessoa atualizou. */
export function updatedLabel(iso: string | null, today: string): string {
  if (!iso) return "ainda não informada";
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
  }).format(new Date(iso));
  const days = Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
  if (days <= 0) return "atualizada hoje";
  if (days === 1) return "atualizada ontem";
  return `atualizada há ${days} dias`;
}

export function CartIcon() {
  return (
    <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[11px] bg-veil/[0.08]">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 6h15l-1.5 8.5H7.5L6 6zM6 6L5 3H2" />
        <circle cx="9" cy="19.5" r="1.4" />
        <circle cx="18" cy="19.5" r="1.4" />
      </svg>
    </span>
  );
}
