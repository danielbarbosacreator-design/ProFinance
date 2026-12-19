"use client";

import { useEffect, useRef, useState } from "react";
import { formatBRL } from "@/lib/money";
import { useRefreshCycle } from "./use-refresh";

/**
 * Número que "conta" até o valor certo: ao abrir, quando muda (ex.: depois de um pagamento)
 * e toda vez que a tela é atualizada (puxar para baixo ou tocar em Início).
 */
export function AnimatedMoney({ cents, className, format = "brl" }: { cents: number; className?: string; format?: "brl" | "pct" }) {
  const [shown, setShown] = useState(cents);
  const from = useRef(0);
  const { loading, tick } = useRefreshCycle();
  const lastTick = useRef(tick);

  useEffect(() => {
    if (lastTick.current !== tick) {
      lastTick.current = tick;
      from.current = 0; // atualizou: conta de novo a partir do zero
    }
    const start = from.current;
    from.current = cents;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce || start === cents ? 0 : 700;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = dur === 0 ? 1 : Math.min((t - t0) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(start + (cents - start) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cents, tick]);

  return (
    <span className={`${className ?? ""} transition-opacity duration-200 ${loading ? "opacity-35" : ""}`}>
      {format === "pct" ? `${shown}%` : formatBRL(shown)}
    </span>
  );
}
