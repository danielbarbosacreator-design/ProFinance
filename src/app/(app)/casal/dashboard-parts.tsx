import Link from "next/link";
import { Card, SubmitButton } from "@/components/ui";
import type { Member, Transaction } from "@/lib/data";
import { shortDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { deleteTransaction, settleUp } from "./actions";

export function BalanceCard({
  householdId,
  me,
  partner,
  myNet,
}: {
  householdId: string;
  me: string;
  partner?: Member;
  myNet: number;
}) {
  if (!partner) {
    return (
      <Card className="bg-brand-soft">
        <p className="font-semibold text-brand-ink">Falta seu par</p>
        <p className="mt-1 text-sm text-brand-ink/80">Convide para começar a dividir os gastos.</p>
        <Link href="/inicio" className="mt-3 inline-block text-sm font-semibold text-brand">
          Gerar convite →
        </Link>
      </Card>
    );
  }

  if (myNet === 0) {
    return (
      <Card>
        <p className="text-sm text-muted">Saldo do casal</p>
        <p className="mt-1 text-xl font-semibold">Tudo acertado entre vocês</p>
      </Card>
    );
  }

  const owesMe = myNet > 0;
  const amount = Math.abs(myNet);
  return (
    <Card className={owesMe ? "bg-brand-soft" : "bg-coral-soft"}>
      <p className={`text-sm ${owesMe ? "text-brand-ink/80" : "text-coral"}`}>
        {owesMe ? `${partner.name} te deve` : `Você deve para ${partner.name}`}
      </p>
      <p className={`money mt-1 text-3xl font-semibold ${owesMe ? "text-brand-ink" : "text-coral"}`}>
        {formatBRL(amount)}
      </p>
      <form action={settleUp} className="mt-4">
        <input type="hidden" name="household_id" value={householdId} />
        <input type="hidden" name="from_user" value={owesMe ? partner.userId : me} />
        <input type="hidden" name="to_user" value={owesMe ? me : partner.userId} />
        <input type="hidden" name="amount_cents" value={amount} />
        <SubmitButton variant="ghost" className="w-full" pendingText="Registrando…">
          {owesMe ? `Recebi ${formatBRL(amount)}` : `Paguei ${formatBRL(amount)}`}
        </SubmitButton>
      </form>
    </Card>
  );
}

export function Stat({ label, value, tone }: { label: string; value: number; tone?: "brand" }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-3 py-3">
      <p className="text-[11px] leading-tight text-muted">{label}</p>
      <p className={`money mt-1 text-sm font-semibold ${tone === "brand" ? "text-brand" : ""}`}>{formatBRL(value)}</p>
    </div>
  );
}

const SPLIT_TAG: Record<string, string> = {
  equal: "Meio a meio",
  proportional: "Proporcional",
  custom: "Combinado",
  individual: "Não dividido",
};

export function TransactionRow({ t, me, names }: { t: Transaction; me: string; names: Record<string, string> }) {
  const myShare = t.splits.find((s) => s.userId === me)?.shareCents;
  const isIncome = t.kind === "income";
  const tag = t.visibility === "private" ? "Privado" : isIncome ? "Receita" : SPLIT_TAG[t.splitMode];

  return (
    <li className="flex items-start justify-between gap-3 px-5 py-3.5">
      <div className="min-w-0">
        <p className="truncate font-medium">{t.description}</p>
        <p className="mt-0.5 text-xs text-muted">
          {shortDate(t.occurredOn)} · {t.category ?? "Sem categoria"} · {isIncome ? "de" : "pago por"} {names[t.paidBy] ?? "—"}
        </p>
        <div className="mt-1.5 flex items-center gap-2">
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
              t.visibility === "private" ? "bg-ink text-white" : "bg-paper text-muted"
            }`}
          >
            {tag}
          </span>
          <form action={deleteTransaction.bind(null, t.id)}>
            <button className="text-[11px] text-muted hover:text-coral">Excluir</button>
          </form>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className={`money font-semibold ${isIncome ? "text-brand" : ""}`}>
          {isIncome ? "+" : ""}
          {formatBRL(t.amountCents)}
        </p>
        {!isIncome && t.splitMode !== "individual" && myShare !== undefined && (
          <p className="money mt-0.5 text-xs text-muted">sua parte {formatBRL(myShare)}</p>
        )}
      </div>
    </li>
  );
}
