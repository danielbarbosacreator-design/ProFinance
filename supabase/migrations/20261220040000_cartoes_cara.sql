-- Cartões com a cara do banco: cor oficial (vem do Pluggy), bandeira e o dia de fechamento.
-- O dia de fechamento é preenchido pela pessoa: o Open Finance do Nubank manda essa data vazia.
alter table public.bank_accounts
  add column if not exists brand_color text check (brand_color ~ '^#[0-9a-f]{6}$'),
  add column if not exists card_brand text check (char_length(card_brand) <= 20),
  add column if not exists close_day smallint check (close_day between 1 and 31);

-- Quem é do espaço pode dizer em que dia o cartão fecha (vale para todos do espaço).
create or replace function public.set_card_close_day(p_account uuid, p_day int)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_day is not null and (p_day < 1 or p_day > 31) then
    raise exception 'invalid_day' using errcode = 'P0001';
  end if;
  select a.household_id into v_household from public.bank_accounts a where a.id = p_account and a.kind = 'credit';
  if v_household is null or not public.is_member(v_household) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  update public.bank_accounts set close_day = p_day where id = p_account;
end $$;

revoke all on function public.set_card_close_day(uuid, int) from public, anon;
grant execute on function public.set_card_close_day(uuid, int) to authenticated;
