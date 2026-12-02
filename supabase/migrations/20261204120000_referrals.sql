-- Indique e ganhe: quem indica ganha 50% de desconto em UMA mensalidade quando o amigo paga a primeira.
-- O desconto é aplicado pelo servidor (crédito no cliente da Stripe); o app só registra quem indicou quem.

create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
drop policy if exists "referral_codes_select_own" on public.referral_codes;
create policy "referral_codes_select_own" on public.referral_codes for select to authenticated using (user_id = auth.uid());
grant select on public.referral_codes to authenticated;
grant all on public.referral_codes to service_role;

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referred_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','qualified','rewarding','rewarded','void')),
  credit_cents integer check (credit_cents is null or credit_cents > 0),
  created_at timestamptz not null default now(),
  qualified_at timestamptz,
  rewarded_at timestamptz,
  check (referrer_id <> referred_id)
);
create index if not exists referrals_referrer_idx on public.referrals(referrer_id, status);
alter table public.referrals enable row level security;
drop policy if exists "referrals_select_own" on public.referrals;
create policy "referrals_select_own" on public.referrals for select to authenticated
  using (referrer_id = auth.uid() or referred_id = auth.uid());
-- Ninguém grava direto: só as funções abaixo e o servidor (service role).
grant select on public.referrals to authenticated;
grant all on public.referrals to service_role;

-- Código do próprio usuário (cria na primeira vez).
create or replace function public.my_referral_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _code text;
  _try int := 0;
  _alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if _uid is null then raise exception 'not_authenticated'; end if;
  select code into _code from public.referral_codes where user_id = _uid;
  if found then return _code; end if;
  loop
    _code := '';
    for i in 1..8 loop
      _code := _code || substr(_alphabet, 1 + floor(random() * length(_alphabet))::int, 1);
    end loop;
    begin
      insert into public.referral_codes(user_id, code) values (_uid, _code);
      return _code;
    exception when unique_violation then
      select code into _code from public.referral_codes where user_id = _uid;
      if found then return _code; end if;
      _try := _try + 1;
      if _try > 5 then raise exception 'code_unavailable'; end if;
    end;
  end loop;
end $$;

-- Registra que EU fui indicado por esse código. Só vale para conta nova (48 h), sem assinatura paga, uma única vez.
-- Resultado: ok | invalid | self | already | too_late
create or replace function public.claim_referral(_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _referrer uuid;
  _created timestamptz;
begin
  if _uid is null then raise exception 'not_authenticated'; end if;
  select user_id into _referrer from public.referral_codes where code = upper(trim(coalesce(_code, '')));
  if _referrer is null then return 'invalid'; end if;
  if _referrer = _uid then return 'self'; end if;
  if exists (select 1 from public.referrals where referred_id = _uid) then return 'already'; end if;
  select created_at into _created from auth.users where id = _uid;
  if _created is null or _created < now() - interval '48 hours' then return 'too_late'; end if;
  if exists (select 1 from public.subscriptions s where s.user_id = _uid and s.status = 'active') then return 'too_late'; end if;
  insert into public.referrals(referrer_id, referred_id) values (_referrer, _uid) on conflict (referred_id) do nothing;
  return 'ok';
end $$;

revoke all on function public.my_referral_code(), public.claim_referral(text) from public, anon;
grant execute on function public.my_referral_code(), public.claim_referral(text) to authenticated;
