"use client";

import { useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { removeAvatar, saveAvatar } from "./actions";

const SIZE = 320;

/** Recorta no centro, reduz e tira os dados da foto (como localização) antes de enviar. */
async function toSquare(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = fail;
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
    const encode = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85));
    const webp = await encode("image/webp");
    if (webp && webp.type === "image/webp") return webp;
    const jpg = await encode("image/jpeg");
    if (!jpg) throw new Error("encode");
    return jpg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AvatarPicker({ url, name }: { url: string | null; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    start(async () => {
      try {
        const blob = await toSquare(file);
        const fd = new FormData();
        fd.set("avatar", new File([blob], blob.type === "image/webp" ? "foto.webp" : "foto.jpg", { type: blob.type }));
        const res = await saveAvatar(fd);
        if (res.error) setError(res.error);
      } catch {
        setError("Não deu para ler essa imagem. Tente outra.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  return (
    <div className="flex items-center gap-4">
      <button type="button" onClick={() => input.current?.click()} className="press relative shrink-0 rounded-[20px]" aria-label="Trocar foto">
        <Avatar url={url} size={72} className={pending ? "opacity-50" : ""} />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-ink text-paper">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
          </svg>
        </span>
      </button>
      <div className="min-w-0">
        <p className="truncate font-semibold">{name}</p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <button type="button" onClick={() => input.current?.click()} disabled={pending} className="font-medium text-ink underline-offset-2 hover:underline">
            {pending ? "Enviando…" : url ? "Trocar foto" : "Adicionar foto"}
          </button>
          {url && !pending && (
            <button type="button" onClick={() => start(() => removeAvatar())} className="text-muted hover:text-ink">
              Remover
            </button>
          )}
        </div>
        {error && <p className="mt-1 text-xs text-late-ink">{error}</p>}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
