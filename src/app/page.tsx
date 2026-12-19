import Link from "next/link";
import { Logo } from "@/components/logo";

const points = [
  { title: "Entra e sai, num olhar", text: "Quanto entra, quanto sai e quanto ainda falta pagar no mês." },
  { title: "Contas em dia", text: "Vencimentos, parcelas e o que já foi pago. Pagar é um toque." },
  { title: "Pessoal e empresa separados", text: "Cada coisa no seu lugar, sem misturar o dinheiro." },
  { title: "Se quiser, a dois", text: "Inclua o cônjuge ou um sócio para acompanhar junto." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-8">
      <Logo className="text-lg" />

      <div className="mt-16 flex-1">
        <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight">
          Seu dinheiro, <span className="text-muted">sem bagunça</span>.
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">
          Um painel simples para saber o que entra, o que sai e o que vence.
        </p>

        <ul className="mt-10 space-y-5">
          {points.map((p) => (
            <li key={p.title} className="border-l-2 border-veil/15 pl-4">
              <p className="font-semibold">{p.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{p.text}</p>
            </li>
          ))}
        </ul>
      </div>

      <Link
        href="/entrar"
        className="press mt-10 inline-flex h-14 w-full items-center justify-center rounded-[18px] bg-ink text-base font-semibold text-paper"
      >
        Começar
      </Link>
      <p className="mt-3 text-center text-xs text-muted">Entre com seu e-mail. Sem senha.</p>
    </main>
  );
}
