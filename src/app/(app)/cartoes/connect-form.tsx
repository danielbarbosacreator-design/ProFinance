"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { savePluggyLink, type ConnectState } from "./actions";

const field =
  "w-full rounded-[14px] border border-veil/10 bg-field px-3.5 py-3 text-[15px] text-ink outline-none placeholder:text-muted/70 focus:border-ink";

function Submit({ again }: { again: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="press flex h-14 w-full items-center justify-center gap-2 rounded-[18px] bg-ink font-semibold text-paper disabled:opacity-70"
    >
      {pending && <span className="h-4 w-4 animate-spin rounded-full border-2 border-paper/30 border-t-paper" aria-hidden="true" />}
      {pending ? "Conectando e buscando seus dados…" : again ? "Salvar e atualizar" : "Conectar meus bancos"}
    </button>
  );
}

/** Onde cada pessoa cola as próprias chaves do MeuPluggy (Acesso via API). */
export function ConnectForm({ again = false }: { again?: boolean }) {
  const [state, action] = useActionState<ConnectState, FormData>(savePluggyLink, {});
  const [show, setShow] = useState(false);
  const v = state.values;

  return (
    <form action={action} className="space-y-4" autoComplete="off">
      {again && <input type="hidden" name="again" value="1" />}
      <div>
        <label htmlFor="client_id" className="mb-1.5 block text-sm font-medium">
          Client ID
        </label>
        <input
          key={`id-${state.at ?? 0}`}
          id="client_id"
          name="client_id"
          defaultValue={v?.clientId ?? ""}
          placeholder="00000000-0000-0000-0000-000000000000"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={`${field} font-mono text-[13px]`}
          required
        />
      </div>

      <div>
        <label htmlFor="client_secret" className="mb-1.5 block text-sm font-medium">
          Client Secret
        </label>
        <div className="relative">
        <input
          id="client_secret"
          name="client_secret"
          type={show ? "text" : "password"}
          placeholder="Cole aqui"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          data-1p-ignore
          data-lpignore="true"
          className={`${field} pr-20 font-mono text-[13px]`}
          required
        />
          <button
            type="button"
            onClick={() => setShow((x) => !x)}
            className="absolute inset-y-0 right-0 px-3.5 text-xs font-semibold text-muted"
            aria-pressed={show}
          >
            {show ? "Ocultar" : "Mostrar"}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-muted">Toque em Mostrar para conferir: tem que aparecer letras e números, não bolinhas. Fica guardado criptografado. Nem você nem quem usa o app vê depois.</p>
      </div>

      <div>
        <label htmlFor="item_ids" className="mb-1.5 block text-sm font-medium">
          IDs das conexões (itemId)
        </label>
        <textarea
          key={`items-${state.at ?? 0}`}
          id="item_ids"
          name="item_ids"
          rows={3}
          defaultValue={v?.itemIds ?? ""}
          placeholder={again ? "Deixe vazio para manter as conexões atuais." : "Um por linha. Pode colar junto com o nome do banco."}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={`${field} resize-none font-mono text-[13px]`}
          required={!again}
        />
      </div>

      {state.error && (
        <p role="alert" className="rounded-[14px] bg-late-soft px-3.5 py-2.5 text-sm text-late-ink">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="rise rounded-[14px] bg-paid-soft px-3.5 py-2.5 text-sm text-paid-ink">
          Bancos conectados. Os dados já estão aqui embaixo.
        </p>
      )}

      <Submit again={again} />
    </form>
  );
}
