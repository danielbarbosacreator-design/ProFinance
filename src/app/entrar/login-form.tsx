"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { sendCode, verifyCode, type LoginState } from "./actions";

export function LoginForm() {
  const next = useSearchParams().get("next") ?? "";
  const [emailState, emailAction] = useActionState<LoginState, FormData>(sendCode, { step: "email", next });
  const [codeState, codeAction] = useActionState<LoginState, FormData>(verifyCode, { step: "code" });

  if (emailState.step === "code") {
    return (
      <form action={codeAction} className="space-y-4">
        <input type="hidden" name="email" value={emailState.email ?? ""} />
        <input type="hidden" name="next" value={emailState.next ?? ""} />
        <p className="text-sm leading-relaxed text-muted">
          Enviamos um código para <strong className="text-ink">{emailState.email}</strong>. Digite abaixo ou toque no
          link do e-mail.
        </p>
        <div>
          <label htmlFor="token" className={labelClass}>
            Código
          </label>
          <input
            id="token"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            required
            className={`${inputClass} text-center font-mono text-2xl tracking-[0.4em]`}
            placeholder="••••••"
          />
        </div>
        <FormMessage error={codeState.error} />
        <SubmitButton className="w-full" pendingText="Conferindo…">
          Entrar
        </SubmitButton>
      </form>
    );
  }

  return (
    <form action={emailAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className={labelClass}>
          Seu e-mail
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={emailState.email}
          className={inputClass}
          placeholder="voce@email.com"
        />
      </div>
      <FormMessage error={emailState.error} />
      <SubmitButton className="w-full" pendingText="Enviando…">
        Receber código
      </SubmitButton>
    </form>
  );
}
