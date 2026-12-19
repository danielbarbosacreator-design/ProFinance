"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Toast = { id: number; message: string; actionLabel?: string; onAction?: () => void; tone?: "ok" | "error" };
type Ctx = { show: (t: Omit<Toast, "id">) => void };

const ToastCtx = createContext<Ctx>({ show: () => {} });
export const useToast = () => useContext(ToastCtx);

/** Aviso flutuante acima da barra de baixo (ex.: "Paga · Desfazer"). Some sozinho em 5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback((t: Omit<Toast, "id">) => {
    window.clearTimeout(timer.current);
    setToast({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+84px)] z-40 mx-auto flex max-w-xl justify-center px-4">
        {toast && (
          <div
            key={toast.id}
            className="rise pointer-events-auto flex w-full items-center gap-3 rounded-[18px] border border-veil/10 bg-bar px-4 py-3 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)]"
          >
            <span
              aria-hidden="true"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${toast.tone === "error" ? "bg-late-soft text-late-ink" : "bg-paid-soft text-paid-ink"}`}
            >
              {toast.tone === "error" ? (
                "!"
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12l5 5 9-10" />
                </svg>
              )}
            </span>
            <p className="min-w-0 flex-1 text-sm font-medium">{toast.message}</p>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
                className="press shrink-0 rounded-full bg-veil/10 px-3 py-1.5 text-xs font-semibold"
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}
