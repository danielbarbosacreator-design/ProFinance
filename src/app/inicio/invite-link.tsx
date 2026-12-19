"use client";

import { useState, useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function InviteLink({ token }: { token: string }) {
  const origin = useSyncExternalStore(subscribe, () => window.location.origin, () => "");
  const url = `${origin}/convite/${token}`;
  const [copied, setCopied] = useState(false);

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "ProFinance", text: "Vem organizar nosso dinheiro comigo:", url });
        return;
      } catch {
        // cancelado: cai para copiar
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-3">
      <p className="break-all rounded-xl border border-dashed border-line bg-field px-3.5 py-3 font-mono text-xs text-muted">
        {url}
      </p>
      <button
        type="button"
        onClick={share}
        className="inline-flex w-full items-center justify-center rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-on-brand transition hover:bg-brand-ink"
      >
        {copied ? "Link copiado!" : "Enviar convite"}
      </button>
    </div>
  );
}
