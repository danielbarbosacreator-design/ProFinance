"use client";

import { useEffect, useRef, useState } from "react";
import { formatBRL } from "@/lib/money";

/** Valor em reais que "conta" até o número certo (e anima quando muda depois de um pagamento). */
export function AnimatedMoney({ cents, className }: { cents: number; className?: string }) {
  const [shown, setShown] = useState(cents);
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    from.current = cents;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce || start === cents ? 0 : 600;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = dur === 0 ? 1 : Math.min((t - t0) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(start + (cents - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cents]);

  return <span className={className}>{formatBRL(shown)}</span>;
}
