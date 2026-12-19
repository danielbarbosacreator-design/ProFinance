import { ViewTransition, type ReactNode } from "react";

/** Desliza a tela para frente/para trás conforme o link usado (transitionTypes). */
export function PageTransition({ children }: { children: ReactNode }) {
  const dir = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" } as const;
  return (
    <ViewTransition enter={dir} exit={dir} default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
