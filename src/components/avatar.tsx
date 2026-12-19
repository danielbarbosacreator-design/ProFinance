import { LogoMark } from "@/components/logo";

/** Foto da pessoa; sem foto, mostra o símbolo do app. */
export function Avatar({ url, size = 44, className = "" }: { url: string | null; size?: number; className?: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={size} height={size} className={`rounded-full border border-white/15 object-cover ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span className={`inline-flex overflow-hidden rounded-full ${className}`} style={{ width: size, height: size }}>
      <LogoMark className="h-full w-full" />
    </span>
  );
}
