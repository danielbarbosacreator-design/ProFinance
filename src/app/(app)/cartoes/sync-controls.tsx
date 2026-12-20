"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/toast";
import { disconnectBanks, syncNow } from "./actions";

/** "Atualizar agora" e "Desconectar" dos bancos de quem está logado. */
export function SyncControls() {
  const toast = useToast();
  const [syncing, startSync] = useTransition();
  const [removing, startRemove] = useTransition();
  const [confirm, setConfirm] = useState(false);

  function sync() {
    startSync(async () => {
      const res = await syncNow();
      toast.show(res.error ? { message: res.error, tone: "error" } : { message: res.note ?? "Bancos atualizados" });
    });
  }

  function remove() {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    startRemove(async () => {
      const res = await disconnectBanks();
      setConfirm(false);
      toast.show(res.error ? { message: res.error, tone: "error" } : { message: "Bancos desconectados. As chaves foram apagadas." });
    });
  }

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={sync}
        disabled={syncing || removing}
        className="press inline-flex h-11 items-center gap-2 rounded-[14px] bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-70"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={syncing ? "animate-spin" : ""}
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" />
        </svg>
        {syncing ? "Buscando no banco…" : "Atualizar agora"}
      </button>
      <button
        type="button"
        onClick={remove}
        onBlur={() => setConfirm(false)}
        disabled={syncing || removing}
        className={`press h-11 rounded-[14px] px-4 text-sm font-semibold disabled:opacity-70 ${
          confirm ? "bg-late-soft text-late-ink" : "border border-veil/10 text-muted"
        }`}
      >
        {removing ? "Desconectando…" : confirm ? "Toque de novo para desconectar" : "Desconectar"}
      </button>
    </div>
  );
}
