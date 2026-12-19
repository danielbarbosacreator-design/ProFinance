"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

const TRIGGER = 72; // distância (px) para atualizar
const MAX = 120;

/**
 * Puxar a tela para baixo atualiza os dados (sem recarregar a página).
 * Também atualiza quando alguém dispara o evento "pf:refresh" (ex.: tocar em Início estando no Início).
 */
export function PullToRefresh() {
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [pending, start] = useTransition();
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const refresh = () => start(() => router.refresh());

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
  }, [router]);

  const visible = pending || pull > 8;
  const progress = Math.min(1, pull / TRIGGER);
  const y = pending ? 18 : Math.min(pull, MAX) - 34;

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
          className={pending ? "animate-spin" : ""}
          style={pending ? undefined : { transform: `rotate(${progress * 300}deg)`, opacity: 0.35 + progress * 0.65 }}
        >
          <path d="M20 12a8 8 0 11-2.34-5.66M20 4v4h-4" />
        </svg>
      </span>
      <span className="sr-only" role="status">
        {pending ? "Atualizando" : ""}
      </span>
    </div>
  );
}
