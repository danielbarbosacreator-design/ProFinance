import type { Metadata } from "next";
import { PageTransition } from "@/components/motion/page-transition";

export const metadata: Metadata = { title: "Cartões" };

const STEPS = [
  {
    title: "Conecte seus bancos no MeuPluggy",
    text: "Crie a conta, escolha o banco e autorize no app do próprio banco. É só leitura: ninguém paga nem transfere nada por aqui.",
  },
  {
    title: "Ligue o MeuPluggy ao ProFinance",
    text: "Quando a conexão estiver liberada, o botão Conectar banco aparece aqui. Cada um conecta os próprios bancos.",
  },
  {
    title: "Pronto",
    text: "Fatura, limite livre, saldo e compras de cada cartão, com o nome de quem é. Sem entrar em vários apps.",
  },
];

/** Aba Cartões. Enquanto os bancos não estão conectados, explica como conectar. */
export default function CardsPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <h1 className="rise text-3xl font-semibold tracking-tight">Cartões</h1>
        <p className="rise mt-1 text-sm text-muted" style={{ "--d": "40ms" } as React.CSSProperties}>
          Todos os seus cartões e contas num lugar só.
        </p>

        <section className="hero-card rise mt-5 rounded-[28px] p-5" style={{ "--d": "80ms" } as React.CSSProperties}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-soon/15 px-2.5 py-1 text-xs font-semibold text-soon-ink">
            <span className="h-1.5 w-1.5 rounded-full bg-soon" />
            Em preparação
          </span>
          <p className="mt-4 text-xl font-semibold leading-snug">Nenhum banco conectado ainda</p>
          <p className="mt-1.5 text-sm text-soft">
            Quando conectar, aqui aparecem o dinheiro em conta, o limite livre e a fatura de cada cartão.
          </p>
          <a
            href="https://meu.pluggy.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="press mt-5 flex h-14 items-center justify-center gap-2 rounded-[18px] bg-ink font-semibold text-paper"
          >
            Abrir o MeuPluggy
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 17L17 7M9 7h8v8" />
            </svg>
          </a>
        </section>

        <ol className="stagger mt-6 space-y-2">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3 rounded-[20px] border border-veil/[0.07] bg-veil/[0.04] p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-veil/10 text-sm font-semibold">{i + 1}</span>
              <span>
                <span className="block font-medium">{s.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </PageTransition>
  );
}
