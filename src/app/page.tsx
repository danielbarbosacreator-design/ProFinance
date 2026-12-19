import Link from "next/link";
import { Logo } from "@/components/logo";

const points = [
  {
    title: "Do jeito de vocês",
    text: "Meio a meio ou proporcional à renda. Cada gasto respeita o acordo do casal.",
  },
  {
    title: "Quem deve quanto",
    text: "O saldo do casal fica sempre claro. No fim do mês, um toque registra o acerto.",
  },
  {
    title: "Privacidade de verdade",
    text: "Gasto marcado como privado só aparece para quem lançou. Ótimo para presentes.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-8">
      <Logo className="text-lg" />

      <div className="mt-16 flex-1">
        <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight">
          O dinheiro do casal, <span className="text-brand">combinado</span>.
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">
          Lancem os gastos, dividam do jeito que faz sentido para vocês e saibam sempre quem deve quanto.
        </p>

        <ul className="mt-10 space-y-5">
          {points.map((p) => (
            <li key={p.title} className="border-l-2 border-brand/30 pl-4">
              <p className="font-semibold">{p.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{p.text}</p>
            </li>
          ))}
        </ul>
      </div>

      <Link
        href="/entrar"
        className="mt-10 inline-flex w-full items-center justify-center rounded-xl bg-brand px-4 py-4 text-base font-semibold text-on-brand transition hover:bg-brand-ink"
      >
        Começar
      </Link>
      <p className="mt-3 text-center text-xs text-muted">Entre com seu e-mail. Sem senha.</p>
    </main>
  );
}
