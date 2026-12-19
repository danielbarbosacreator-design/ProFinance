import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BillRow } from "@/components/finance/bill-row";
import { EmptyState, FilterBar, hrefWith, Money } from "@/components/finance/bits";
import { Card } from "@/components/ui";
import { isOpen, isOverdue, remainingCents, summarizeBills, type Bill } from "@/lib/finance/calc";
import { getBillsForMonth, getCategoriesFor, loadContext } from "@/lib/finance/data";
import { formatBRL } from "@/lib/money";

export const metadata: Metadata = { title: "Contas" };

const SITUACOES = [
  { key: "", label: "Todas" },
  { key: "abertas", label: "Em aberto" },
  { key: "vencidas", label: "Vencidas" },
  { key: "pagas", label: "Pagas" },
  { key: "renegociar", label: "Renegociar" },
  { key: "a-informar", label: "Sem valor" },
];

export default function BillsPage({ searchParams }: PageProps<"/contas">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-line/50" />}>
      <Bills searchParams={searchParams} />
    </Suspense>
  );
}

function matches(b: Bill, situacao: string, today: string) {
  switch (situacao) {
    case "abertas":
      return isOpen(b);
    case "vencidas":
      return isOverdue(b, today);
    case "pagas":
      return b.status === "paid";
    case "renegociar":
      return b.status === "renegotiating";
    case "a-informar":
      return b.amountCents === null && b.status !== "canceled";
    default:
      return true;
  }
}

async function Bills({ searchParams }: { searchParams: PageProps<"/contas">["searchParams"] }) {
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const ctx = await loadContext(searchParams);
  const { month, today, envId, environments } = ctx;
  const situacao = get("situacao");
  const tipo = get("tipo"); // pagar | receber
  const categoria = get("categoria");
  const dia = get("dia");
  const vista = get("vista") === "calendario" ? "calendario" : "lista";

  const [all, categories] = await Promise.all([getBillsForMonth(month, envId), getCategoriesFor("expense")]);
  const filtered = all.filter(
    (b) =>
      matches(b, situacao, today) &&
      (!tipo || b.direction === (tipo === "receber" ? "receivable" : "payable")) &&
      (!categoria || b.categoryId === categoria) &&
      (!dia || b.dueDate === dia),
  );

  const s = summarizeBills(filtered, "payable", today);
  const params = { amb: envId, mes: month.slice(0, 7), situacao, tipo, categoria, vista: vista === "calendario" ? "calendario" : "", dia };
  const envName = (id: string) => (envId ? undefined : environments.find((e) => e.id === id)?.name);

  // Agrupa por vencimento; "sem data" no fim
  const groups = new Map<string, Bill[]>();
  for (const b of filtered) {
    const k = b.dueDate ?? "sem-data";
    groups.set(k, [...(groups.get(k) ?? []), b]);
  }
  const keys = [...groups.keys()].sort((a, b) => (a === "sem-data" ? 1 : b === "sem-data" ? -1 : a.localeCompare(b)));

  const chip = (active: boolean) =>
    `shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${active ? "bg-brand text-on-brand" : "bg-field text-muted border border-line hover:text-ink"}`;

  return (
    <div className="space-y-4">
      <FilterBar path="/contas" params={params} month={month} envId={envId} environments={environments}>
        <Link href="/contas/nova" className="rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-on-brand hover:bg-brand-ink">
          + Conta
        </Link>
      </FilterBar>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {SITUACOES.map((x) => (
          <Link key={x.key} href={hrefWith("/contas", params, { situacao: x.key, dia: null })} className={chip(situacao === x.key)}>
            {x.label}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form className="flex flex-wrap items-center gap-2" action="/contas">
          {Object.entries(params)
            .filter(([k, v]) => v && !["tipo", "categoria"].includes(k))
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v ?? ""} />
            ))}
          <select name="tipo" defaultValue={tipo} className="rounded-lg border border-line bg-field px-2.5 py-1.5 text-sm">
            <option value="">Pagar e receber</option>
            <option value="pagar">Só a pagar</option>
            <option value="receber">Só a receber</option>
          </select>
          <select name="categoria" defaultValue={categoria} className="rounded-lg border border-line bg-field px-2.5 py-1.5 text-sm">
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button className="rounded-lg border border-line bg-field px-3 py-1.5 text-sm font-medium">Filtrar</button>
        </form>
        <div className="ml-auto flex rounded-lg border border-line bg-field p-0.5 text-sm">
          <Link href={hrefWith("/contas", params, { vista: null })} className={`rounded-md px-3 py-1 ${vista === "lista" ? "bg-paper font-semibold" : "text-muted"}`}>
            Lista
          </Link>
          <Link href={hrefWith("/contas", params, { vista: "calendario", dia: null })} className={`rounded-md px-3 py-1 ${vista === "calendario" ? "bg-paper font-semibold" : "text-muted"}`}>
            Calendário
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Summary label="Contas" value={`${s.count} (${s.paidCount} pagas)`} />
        <Summary label="Total conhecido" value={formatBRL(s.knownTotalCents)} />
        <Summary label="Pago" value={formatBRL(s.settledCents)} />
        <Summary label="Falta pagar" value={formatBRL(s.remainingKnownCents)} extra={s.unknownCount ? `+ ${s.unknownCount} sem valor` : undefined} />
      </div>

      {dia && (
        <p className="text-sm">
          Vencimentos de <strong>{dia.split("-").reverse().join("/")}</strong> ·{" "}
          <Link href={hrefWith("/contas", params, { dia: null })} className="text-brand">
            limpar
          </Link>
        </p>
      )}

      {vista === "calendario" ? (
        <Calendar month={month} bills={all} today={today} params={params} />
      ) : filtered.length === 0 ? (
        <EmptyState title="Nenhuma conta com esses filtros" />
      ) : (
        <div className="space-y-4">
          {keys.map((k) => (
            <Card flush key={k}>
              <h2 className="flex items-center justify-between px-4 pt-3 text-sm font-semibold text-muted sm:px-5">
                <span>{k === "sem-data" ? "Sem data" : k.split("-").reverse().join("/")}</span>
                <span className="money">
                  <Money cents={groups.get(k)!.reduce((t, b) => t + (b.amountCents ?? 0), 0)} />
                </span>
              </h2>
              <ul className="divide-y divide-line">
                {groups.get(k)!.map((b) => (
                  <BillRow key={b.id} bill={b} today={today} envName={envName(b.environmentId)} />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Summary({ label, value, extra }: { label: string; value: string; extra?: string }) {
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2.5">
      <p className="text-xs text-muted">{label}</p>
      <p className="money font-semibold">{value}</p>
      {extra && <p className="text-[11px] text-muted">{extra}</p>}
    </div>
  );
}

function Calendar({ month, bills, today, params }: { month: string; bills: Bill[]; today: string; params: Record<string, string | null> }) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = first.getUTCDay(); // 0 = domingo
  const cells: (string | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`),
  ];
  const byDay = new Map<string, Bill[]>();
  for (const b of bills) if (b.dueDate) byDay.set(b.dueDate, [...(byDay.get(b.dueDate) ?? []), b]);
  const noDate = bills.filter((b) => !b.dueDate).length;

  return (
    <Card className="p-3 sm:p-4">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted">
        {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
          <div key={i} className="py-1">
            {d}
          </div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const list = byDay.get(d) ?? [];
          const open = list.filter((b) => isOpen(b) && b.direction === "payable");
          const overdue = list.some((b) => isOverdue(b, today));
          const due = open.reduce((t, b) => t + (remainingCents(b) ?? 0), 0);
          const unknown = open.some((b) => remainingCents(b) === null);
          return (
            <Link
              key={d}
              href={hrefWith("/contas", params, { vista: null, dia: d })}
              className={`flex min-h-16 flex-col items-stretch rounded-lg border p-1 text-left transition hover:border-brand sm:min-h-20 ${
                d === today ? "border-ink" : "border-line"
              } ${list.length ? "bg-field" : "bg-transparent"}`}
            >
              <span className={`text-xs ${d === today ? "font-bold text-ink" : "text-muted"}`}>{Number(d.slice(8))}</span>
              {list.length > 0 && (
                <>
                  <span className={`mt-auto truncate text-[10px] font-semibold sm:text-[11px] ${overdue ? "text-coral" : open.length ? "text-ink" : "text-brand"}`}>
                    {open.length ? formatBRL(due).replace("R$", "").trim() : "✓"}
                    {unknown ? "+?" : ""}
                  </span>
                  <span className="text-[10px] text-muted">{list.length} conta{list.length > 1 ? "s" : ""}</span>
                </>
              )}
            </Link>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">
        Valor = quanto falta pagar no dia. Vermelho = vencida. “+?” = tem conta sem valor informado.
        {noDate > 0 && ` ${noDate} conta(s) sem data não aparecem no calendário.`}
      </p>
    </Card>
  );
}
