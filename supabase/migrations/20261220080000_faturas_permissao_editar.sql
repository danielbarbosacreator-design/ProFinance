-- As colunas de atualização são liberadas uma a uma (proteção desde o início): faltavam as da fatura.
grant update (card_bank, card_owner) on public.bills to authenticated;
grant update (card_bank, card_owner) on public.recurring_rules to authenticated;
