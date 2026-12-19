import { LogoMark } from "@/components/logo";

/** Foto da pessoa em quadrado de cantos arredondados (como o ícone do app); sem foto, o símbolo do app. */
export function Avatar({ url, size = 44, className = "" }: { url: string | null; size?: number; className?: string }) {
  const radius = Math.round(size * 0.28);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      className={`border border-white/15 object-cover ${className}`}
      style={{ width: size, height: size, borderRadius: radius }}
    />
  ) : (
    <span className={`inline-flex overflow-hidden ${className}`} style={{ width: size, height: size, borderRadius: radius }}>
      <LogoMark className="h-full w-full" />
    </span>
  );
}
