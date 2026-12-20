"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { getPushPublicKey, removePushSubscription, savePushSubscription, sendTestPush } from "./push-actions";

type State = "loading" | "unsupported" | "install" | "denied" | "off" | "on" | "unavailable";

function keyBytes(base64url: string) {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Lembretes de vencimento: cada aparelho ativa o seu. */
export function ReminderSettings() {
  const [state, setState] = useState<State>("loading");
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        if (alive) setState(ios && !standalone ? "install" : "unsupported");
        return;
      }
      const [reg, pub] = await Promise.all([navigator.serviceWorker.register("/sw.js"), getPushPublicKey()]);
      if (!alive) return;
      setKey(pub);
      if (!pub) return setState("unavailable");
      if (Notification.permission === "denied") return setState("denied");
      const sub = await reg.pushManager.getSubscription();
      if (alive) setState(sub && Notification.permission === "granted" ? "on" : "off");
    })().catch(() => alive && setState("unsupported"));
    return () => {
      alive = false;
    };
  }, []);

  async function enable() {
    if (!key) return;
    setBusy(true);
    setNote(null);
    try {
      // No iPhone o pedido de permissão precisa vir direto do toque.
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      const res = await savePushSubscription(sub.toJSON(), navigator.userAgent);
      if (res.error) {
        setNote(res.error);
        return;
      }
      setState("on");
      const t = await sendTestPush();
      setNote(t.sent ? "Enviamos uma notificação de teste." : (t.error ?? "Ativado."));
    } catch {
      setNote("Não foi possível ativar neste aparelho.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setNote(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setNote(null);
    const t = await sendTestPush();
    setNote(t.sent ? "Enviamos uma notificação de teste." : (t.error ?? "Nenhum aparelho ativo encontrado."));
    setBusy(false);
  }

  // Enquanto o servidor de lembretes não está no ar (ou o navegador não suporta), o cartão não aparece.
  if (state === "unavailable" || state === "unsupported") return null;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Lembretes de vencimento</h2>
          <p className="mt-1 text-sm text-muted">
            Às 8h, só quando há algo: vencimentos de hoje e amanhã, entradas do dia e faturas que fecharam. Na segunda, sua semana. Na sexta, o fim de semana quando está livre. No dia 1, o mês. No máximo um aviso por dia. Cada aparelho ativa o seu.
          </p>
        </div>
        {state === "on" && (
          <span className="mt-0.5 shrink-0 rounded-full bg-paid-soft px-2.5 py-1 text-xs font-semibold text-paid-ink">Ativo</span>
        )}
      </div>

      <div className="mt-4">
        {state === "loading" && <div className="h-12 animate-pulse rounded-2xl bg-veil/[0.06]" />}
        {state === "install" && (
          <p className="rounded-2xl bg-veil/[0.05] p-3.5 text-sm">
            No iPhone, os lembretes só funcionam com o app na Tela de Início: no Safari, toque em Compartilhar → <b>Adicionar à Tela de Início</b> e abra o ProFinance por lá.
          </p>
        )}
        {state === "denied" && (
          <p className="rounded-2xl bg-veil/[0.05] p-3.5 text-sm">
            As notificações estão bloqueadas para o ProFinance. Libere em Ajustes do aparelho → Notificações → ProFinance.
          </p>
        )}
        {state === "off" && (
          <button onClick={enable} disabled={busy} className="press h-12 w-full rounded-2xl bg-ink font-semibold text-paper disabled:opacity-60">
            {busy ? "Ativando…" : "Ativar lembretes neste aparelho"}
          </button>
        )}
        {state === "on" && (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={test} disabled={busy} className="press h-11 rounded-2xl border border-veil/10 bg-veil/[0.05] text-sm font-medium disabled:opacity-60">
              Enviar teste
            </button>
            <button onClick={disable} disabled={busy} className="press h-11 rounded-2xl text-sm font-medium text-muted disabled:opacity-60">
              Desativar
            </button>
          </div>
        )}
        {note && <p className="rise mt-2 text-sm text-soft">{note}</p>}
      </div>
    </Card>
  );
}
