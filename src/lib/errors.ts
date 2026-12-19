// Traduz os códigos de erro do banco (raise exception '...') para mensagens em português.
const MESSAGES: Record<string, string> = {
  not_authenticated: "Sua sessão expirou. Entre de novo.",
  already_in_household: "Você já faz parte de um espaço.",
  household_full: "Esse espaço já tem duas pessoas.",
  no_household: "Crie seu espaço antes de continuar.",
  invalid_invite: "Esse convite é inválido, já foi usado ou expirou.",
  payer_not_member: "Quem pagou precisa fazer parte do espaço.",
  private_must_be_own: "Gasto privado só pode ser lançado por quem pagou.",
  invalid_category: "Categoria inválida.",
  invalid_account: "Conta inválida.",
  invalid_card: "Cartão inválido.",
};

export function friendlyError(error: { message?: string } | null | undefined): string {
  const msg = error?.message ?? "";
  for (const [code, text] of Object.entries(MESSAGES)) {
    if (msg.includes(code)) return text;
  }
  return "Algo deu errado. Tente de novo em instantes.";
}
