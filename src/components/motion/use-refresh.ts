"use client";

import { useEffect, useState } from "react";

/** Eventos de atualização da tela: "pf:refreshing" (começou) e "pf:refreshed" (terminou). */
export function useRefreshCycle() {
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setLoading(true);
    const off = () => {
      setLoading(false);
      setTick((n) => n + 1);
    };
    window.addEventListener("pf:refreshing", on);
    window.addEventListener("pf:refreshed", off);
    return () => {
      window.removeEventListener("pf:refreshing", on);
      window.removeEventListener("pf:refreshed", off);
    };
  }, []);
  return { loading, tick };
}
