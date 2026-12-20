-- Mostrar ou esconder o saldo de uma conta (ex.: conta no cheque especial que a pessoa não quer ver).
-- Escondida: some do cartão e do "Dinheiro em conta", e o saldo que vier em print não é salvo. Nada é apagado.
alter table public.bank_accounts add column if not exists show_balance boolean not null default true;
grant insert (show_balance), update (show_balance) on public.bank_accounts to authenticated;
