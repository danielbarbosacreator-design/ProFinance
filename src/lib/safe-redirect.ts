/** Aceita só caminhos internos ("/painel"), nunca "//site.com" ou URLs externas. */
export function safeNext(next: string | null | undefined, fallback = "/inicio"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
