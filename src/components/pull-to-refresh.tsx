"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

const TRIGGER = 72; // distância (px) para atualizar
const MAX = 120;
const MIN_SPIN = 700; // ms mínimos girando

/**
 * Puxar a tela para baixo atualiza os dados (sem recarregar a página).
 * Também atualiza quando alguém dispara o evento "pf:refresh" (ex.: tocar em Início estando no Início).
 */
export function PullToRefresh() {
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [pending, start] = useTransition();
  const [loading, setLoading] = useState(false);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);
  const run = useRef<{ t0: number; sawPending: boolean; fallback: number } | null>(null);

  // Fim da atualização: segura o giro um instante (para dar para perceber) e avisa a tela para refazer os números.
  const finish = useCallback(() => {
    const r = run.current;
    if (!r) return;
    run.current = null;
    window.clearTimeout(r.fallback);
    const wait = Math.max(0, MIN_SPIN - (performance.now() - r.t0));
    window.setTimeout(() => {
      setLoading(false);
      window.dispatchEvent(new Event("pf:refreshed"));
    }, wait);
  }, []);

  useEffect(() => {
    if (!run.current) return;
    if (pending) run.current.sawPending = true;
    else if (run.current.sawPending) finish();
  }, [pending, finish]);

  useEffect(() => {
    const refresh = () => {
      if (run.current) return; // já está atualizando
      run.current = { t0: performance.now(), sawPending: false, fallback: window.setTimeout(finish, 8000) };
      setLoading(true);
      window.dispatchEvent(new Event("pf:refreshing"));
      start(() => router.refresh());
    };

    const onStart = (e: TouchEvent) => {
      startY.current = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy <= 0 || window.scrollY > 0) {
        pullRef.current = 0;
        setPull(0);
        return;
      }
      const eased = Math.min(MAX, dy * 0.55);
      pullRef.current = eased;
      setPull(eased);
    };
    const onEnd = () => {
      if (startY.current !== null && pullRef.current >= TRIGGER) refresh();
      startY.current = null;
      pullRef.current = 0;
      setPull(0);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    window.addEventListener("pf:refresh", refresh);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("pf:refresh", refresh);
    };
  }, [router, finish]);

  const busy = loading || pending;
  const visible = busy || pull > 8;
  const progress = Math.min(1, pull / TRIGGER);
  const y = busy ? 18 : Math.min(pull, MAX) - 34;

  return (
    <div
      aria-hidden={!visible}
      className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-50 flex justify-center"
      style={{
        transform: `translateY(${y}px)`,
        opacity: visible ? 1 : 0,
        transition: pull > 0 ? "none" : "transform 0.3s cubic-bezier(0.2,0.8,0.2,1), opacity 0.2s ease",
      }}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-veil/10 bg-bar text-ink shadow-[0_10px_24px_-10px_rgba(0,0,0,0.6)]">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          className={busy ? "animate-spin" : ""}
          style={busy ? undefined : { transform: `rotate(${progress * 300}deg)`, opacity: 0.35 + progress * 0.65 }}
        >
          <path d="M20 12a8 8 0 11-2.34-5.66M20 4v4h-4" />
        </svg>
      </span>
      <span className="sr-only" role="status">
        {busy ? "Atualizando" : ""}
      </span>
    </div>
  );
}
