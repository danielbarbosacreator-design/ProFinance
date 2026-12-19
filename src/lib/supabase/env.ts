// Endereço e chave PÚBLICA (publishable) do projeto Supabase do ProFinance.
// A chave publishable é feita para ficar no navegador: quem protege os dados é o login + RLS no banco.
// Variáveis de ambiente, se definidas, têm prioridade (ex.: outro projeto em testes).
const DEFAULT_URL = "https://pqtcfzlkrmmkxhlnmcsk.supabase.co";
const DEFAULT_PUBLISHABLE_KEY = "sb_publishable_KdaPYCWVh9qCXD3xIFTGGw_CnWhlCYw";

export function supabaseEnv() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || DEFAULT_PUBLISHABLE_KEY,
  };
}

export function hasSupabaseEnv() {
  return true;
}
