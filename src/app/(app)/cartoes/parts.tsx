import { APP_TIME_ZONE, shortDate } from "@/lib/dates";
import {
  billPayment,
  cardTheme,
  installment,
  withoutInstallment,
  type BankAccount,
  type BankTx,
} from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";

// Pedaços usados pela lista de cartões e pelo detalhe de um cartão.

export function syncedLabel(iso: string, today: string) {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
  }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return day === today ? `hoje às ${time}` : `${shortDate(day)} às ${time}`;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
export const accountLabel = (a: BankAccount) =>
  a.kind === "credit" ? a.institution : `Conta ${a.institution}`;

/** Situação da última fatura: "paga" só quando o pagamento aparece no próprio cartão. */
export function LastBill({
  card,
  txs,
  today,
}: {
  card: BankAccount;
  txs: BankTx[];
  today: string;
}) {
  if (card.billCents === null) return null;
  const paid = billPayment(card, txs);
  const due = card.billDueDate;
  return (
    <>
      <span className="block text-[11px] text-muted">
        Última · <span className="money">{formatBRL(card.billCents)}</span>
      </span>
      {paid ? (
        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-paid-soft px-2 py-0.5 text-xs font-semibold text-paid-ink">
          ✓ paga {shortDate(paid.paidOn)}
        </span>
      ) : due ? (
        <span className="mt-1 block text-xs text-soft">
          {due === today
            ? "vence hoje"
            : `${due < today ? "vencimento" : "vence"} ${shortDate(due)}`}
        </span>
      ) : null}
    </>
  );
}

export function TxRow({
  tx,
  account,
  owner,
  showAccount = true,
}: {
  tx: BankTx;
  account?: BankAccount;
  owner: string | null;
  showAccount?: boolean;
}) {
  const parcel = installment(tx.description);
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-veil/[0.03] px-3.5 py-2.5">
      {showAccount && (
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: cardTheme(account?.brandColor ?? null).dot }}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-medium">
            {withoutInstallment(tx.description)}
          </span>
          {parcel && (
            <span className="shrink-0 rounded-md bg-veil/[0.08] px-1.5 py-px text-[11px] text-soft">
              parcela {parcel.n}/{parcel.of}
              {parcel.n === parcel.of ? " · última" : ""}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {shortDate(tx.occurredOn)}
          {showAccount && account ? ` · ${accountLabel(account)}` : ""}
          {owner ? ` · ${owner}` : ""}
        </span>
      </span>
      <span className="money shrink-0 text-[15px] font-semibold">
        {formatBRL(tx.amountCents)}
      </span>
    </li>
  );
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
