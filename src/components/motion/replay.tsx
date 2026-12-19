"use client";

import { Fragment, type ReactNode } from "react";
import { useRefreshCycle } from "./use-refresh";

/** Refaz a animação de entrada do conteúdo (anel, barras) quando a tela é atualizada. */
export function Replay({ children }: { children: ReactNode }) {
  const { tick } = useRefreshCycle();
  return <Fragment key={tick}>{children}</Fragment>;
}
