import type { CSSProperties } from "react";
import { cardTheme, type CardView } from "@/lib/finance/banks";
import { formatBRL } from "@/lib/money";

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Frente do cartão com a cor do banco (sem logo): nome, dono, limite livre e uso. */
export function CardFace({
  card,
  owner,
  large = false,
  limitAge = null,
  account = null,
}: {
  card: CardView;
  owner: string | null;
  large?: boolean;
  /** "há 5 dias" quando o limite livre já pode estar velho. */
  limitAge?: string | null;
  /** Conta do mesmo banco e da mesma pessoa: o cartão vira "conta e cartão", com o saldo ao lado do livre. */
  account?: { balanceCents: number | null; age: string | null } | null;
}) {
  const t = cardTheme(card.brandColor);
  const soft =
    t.ink === "#ffffff" ? "rgb(255 255 255 / 0.78)" : "rgb(11 11 12 / 0.7)";
  const track =
    t.ink === "#ffffff" ? "rgb(255 255 255 / 0.22)" : "rgb(11 11 12 / 0.15)";
  const fill =
    card.level === "full"
      ? "#ff9a9a"
      : card.level === "near"
        ? "#ffc58a"
        : t.ink;
  const free =
    card.availableLimitCents === null
      ? null
      : Math.max(card.availableLimitCents, 0);
  const style: CSSProperties = {
    background: t.background,
    color: t.ink,
    boxShadow: `0 14px 30px ${t.shadow}`,
  };

  return (
    <div
      className={`relative overflow-hidden rounded-[20px] p-[18px] ${large ? "h-[210px]" : "h-[196px]"}`}
      style={style}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={`truncate font-bold tracking-tight ${large ? "text-xl" : "text-lg"}`}
          >
            {card.institution}
          </p>
          <p className="truncate text-xs" style={{ color: soft }}>
            {account
              ? "Conta e cartão"
              : card.name && card.name !== card.institution
                ? `${cap(card.name)} · crédito`
                : "Cartão de crédito"}
          </p>
        </div>
        {owner && (
          <span className="shrink-0 rounded-full bg-black/25 px-2.5 py-1 text-xs font-semibold">
            {owner}
          </span>
        )}
      </div>

      {large && (
        <span
          aria-hidden="true"
          className="absolute left-[18px] top-[72px] h-[25px] w-[34px] rounded-md"
          style={{
            background:
              "linear-gradient(135deg, rgb(255 255 255 / 0.45), rgb(255 255 255 / 0.15))",
          }}
        />
      )}

      <div className="absolute inset-x-[18px] bottom-4">
        {account ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <p className="truncate text-[11px]" style={{ color: soft }}>
                Na conta{account.age ? ` · ${account.age}` : ""}
              </p>
              <p
                className={`money truncate font-semibold leading-tight ${large ? "text-[26px]" : "text-[22px]"}`}
              >
                {account.balanceCents === null
                  ? "—"
                  : formatBRL(account.balanceCents)}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="truncate text-[11px]" style={{ color: soft }}>
                Livre no cartão{limitAge ? ` · ${limitAge}` : ""}
              </p>
              <p
                className={`money truncate font-semibold leading-tight ${large ? "text-[26px]" : "text-[22px]"}`}
              >
                {free === null ? "—" : formatBRL(free)}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px]" style={{ color: soft }}>
                Livre{limitAge ? ` · ${limitAge}` : ""}
              </p>
              <p
                className={`money font-semibold leading-tight ${large ? "text-[30px]" : "text-[26px]"}`}
              >
                {free === null ? "—" : formatBRL(free)}
              </p>
            </div>
            {card.cardBrand && (
              <span
                className="shrink-0 text-[10px] tracking-[0.14em]"
                style={{ color: soft }}
              >
                {card.cardBrand.toUpperCase()}
              </span>
            )}
          </div>
        )}
        {card.usedPct !== null && card.creditLimitCents !== null ? (
          <>
            <div
              className="mt-2.5 h-1.5 overflow-hidden rounded-full"
              style={{ background: track }}
              role="img"
              aria-label={`${card.usedPct}% do limite usado`}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(card.usedPct, 2)}%`,
                  background: fill,
                }}
              />
            </div>
            <div
              className="mt-1.5 flex justify-between gap-2 text-[11px]"
              style={{ color: soft }}
            >
              <span>
                {card.level === "full" ? (
                  "limite todo usado"
                ) : large && card.usedCents !== null ? (
                  <>
                    usado{" "}
                    <span className="money">{formatBRL(card.usedCents)}</span>
                  </>
                ) : (
                  `${card.usedPct}% usado`
                )}
              </span>
              <span className="money">
                limite {formatBRL(card.creditLimitCents)}
              </span>
            </div>
          </>
        ) : (
          <p className="mt-2.5 text-[11px]" style={{ color: soft }}>
            O banco não informou o limite.
          </p>
        )}
      </div>
    </div>
  );
}
