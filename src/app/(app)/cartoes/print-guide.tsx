// O que fotografar no app do banco: com essas três telas o app preenche conta e cartão sozinho.
const SHOTS = [
  {
    title: "Saldo em conta",
    text: "a tela inicial, onde aparece quanto tem na conta",
  },
  {
    title: "Fatura do cartão",
    text: "a tela do cartão de crédito, com a fatura atual",
  },
  { title: "Limite", text: "a tela do limite, com o disponível e o total" },
];

export function PrintGuide({ compact = false }: { compact?: boolean }) {
  return (
    <div>
      <p className={`${compact ? "text-sm" : "text-[15px]"} text-soft`}>
        No app do banco, tire print destas telas:
      </p>
      <ol className="mt-3 space-y-2.5">
        {SHOTS.map((s, i) => (
          <li
            key={s.title}
            className={`flex gap-3 ${compact ? "text-sm" : "text-[15px]"}`}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-veil/10 text-sm font-semibold">
              {i + 1}
            </span>
            <span className="pt-0.5">
              <span className="font-semibold">{s.title}</span>
              <span className="text-soft">: {s.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={`mt-3 ${compact ? "text-sm" : "text-[15px]"} text-soft`}>
        Mande todos de uma vez. O app reconhece o banco, junta conta e cartão
        num cartão só e você confere antes de salvar.
      </p>
    </div>
  );
}
