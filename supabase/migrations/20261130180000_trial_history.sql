-- Trava contra teste grátis repetido: apagar a conta e criar outra com o mesmo e-mail NÃO dá teste novo.
-- Guardamos só um "carimbo" (hash do e-mail, sem o e-mail em si) com as datas do teste.
-- Quem volta recebe o mesmo vencimento de antes (se ainda sobra tempo, mantém; se acabou, já nasce encerrado).

create or replace function public.norm_email(_e text)
returns text language sql immutable
as $$
  select case
    when d in ('gmail.com','googlemail.com') then replace(split_part(lo,'+',1),'.','') || '@gmail.com'
    else split_part(lo,'+',1) || '@' || d
  end
  from (select lower(trim(split_part(coalesce(_e,''),'@',1))) as lo, lower(trim(split_part(coalesce(_e,''),'@',2))) as d) t
$$;

create or replace function public.email_hash_of(_uid uuid)
returns text language sql stable security definer
set search_path to 'public', 'auth', 'pg_temp'
as $$
  select encode(sha256(convert_to(public.norm_email(u.email),'UTF8')),'hex') from auth.users u where u.id = _uid
$$;
revoke all on function public.email_hash_of(uuid) from public, anon, authenticated;
grant execute on function public.email_hash_of(uuid) to service_role;

create table if not exists public.trial_history (
  email_hash text primary key,
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  bonus_used boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.trial_history enable row level security;
revoke all on public.trial_history from anon, authenticated;
grant all on public.trial_history to service_role;

-- Registra/atualiza o carimbo sempre que um teste é criado ou estendido.
create or replace function public.track_trial()
returns trigger language plpgsql security definer
set search_path to 'public', 'auth', 'pg_temp'
as $$
declare h text;
begin
  if new.plan_code <> 'trial' or new.trial_ends_at is null then return new; end if;
  h := public.email_hash_of(new.user_id);
  if h is null then return new; end if;
  insert into public.trial_history (email_hash, trial_started_at, trial_ends_at)
  values (h, coalesce(new.trial_started_at, now()), new.trial_ends_at)
  on conflict (email_hash) do update
    set trial_ends_at = greatest(public.trial_history.trial_ends_at, excluded.trial_ends_at),
        trial_started_at = least(public.trial_history.trial_started_at, excluded.trial_started_at),
        updated_at = now();
  return new;
end;
$$;
drop trigger if exists trg_track_trial on public.subscriptions;
create trigger trg_track_trial after insert or update on public.subscriptions
  for each row execute function public.track_trial();

-- Contas que já existem entram no carimbo (inclui quem já usou o bônus do questionário).
insert into public.trial_history (email_hash, trial_started_at, trial_ends_at, bonus_used)
select public.email_hash_of(s.user_id), min(coalesce(s.trial_started_at, s.created_at)), max(s.trial_ends_at),
       coalesce(bool_or(f.bonus_granted), false)
from public.subscriptions s
left join public.feedback_responses f on f.user_id = s.user_id
where s.trial_ends_at is not null and s.plan_code <> 'admin' and public.email_hash_of(s.user_id) is not null
group by public.email_hash_of(s.user_id)
on conflict (email_hash) do nothing;

-- Criação do trial: quem já teve teste volta com as mesmas datas.
create or replace function public.ensure_subscription()
returns public.subscriptions
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  uid uuid := auth.uid();
  sub public.subscriptions;
  trial_days constant integer := 7;
  h text;
  hist public.trial_history;
  t_start timestamptz := now();
  t_end timestamptz := now() + (trial_days || ' days')::interval;
begin
  if uid is null then
    raise exception 'Nao autenticado' using errcode = 'insufficient_privilege';
  end if;

  select * into sub from public.subscriptions where user_id = uid;
  if found then return sub; end if;

  perform pg_advisory_xact_lock(hashtextextended('subscription:' || uid::text, 0));

  h := public.email_hash_of(uid);
  if h is not null then
    select * into hist from public.trial_history where email_hash = h;
    if found then
      t_start := hist.trial_started_at;
      t_end := hist.trial_ends_at;
    end if;
  end if;

  insert into public.subscriptions (
    user_id, plan_code, status, trial_started_at, trial_ends_at,
    current_period_started_at, current_period_ends_at
  )
  values (uid, 'trial', 'trialing', t_start, t_end, t_start, t_end)
  on conflict (user_id) do nothing;

  select * into sub from public.subscriptions where user_id = uid;
  return sub;
end;
$$;
revoke all on function public.ensure_subscription() from public, anon;
grant execute on function public.ensure_subscription() to authenticated, service_role;

-- O bônus de +30 dias do questionário também é uma vez por e-mail.
create or replace function public.my_bonus_used()
returns boolean language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce((select bonus_used from public.trial_history where email_hash = public.email_hash_of(auth.uid())), false)
$$;
revoke all on function public.my_bonus_used() from public, anon;
grant execute on function public.my_bonus_used() to authenticated, service_role;

create or replace function public.submit_feedback(_answers jsonb, _nps integer)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  uid uuid := auth.uid();
  sub public.subscriptions;
  granted boolean := false;
  new_end timestamptz;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if _answers is null or jsonb_typeof(_answers) <> 'object' then raise exception 'invalid answers'; end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || uid::text, 0));

  if exists (select 1 from public.feedback_responses where user_id = uid) then
    select * into sub from public.subscriptions where user_id = uid;
    return jsonb_build_object('already', true, 'granted', false, 'trial_ends_at', sub.trial_ends_at);
  end if;

  select * into sub from public.subscriptions where user_id = uid for update;
  if found and sub.plan_code = 'trial' and not public.my_bonus_used() then
    new_end := greatest(now() + interval '30 days', coalesce(sub.trial_ends_at, now()));
    update public.subscriptions
      set status = 'trialing', trial_ends_at = new_end, current_period_ends_at = new_end
      where user_id = uid;
    update public.trial_history set bonus_used = true, updated_at = now()
      where email_hash = public.email_hash_of(uid);
    granted := true;
  end if;

  insert into public.feedback_responses (user_id, answers, nps, bonus_granted)
  values (uid, _answers, _nps, granted);

  return jsonb_build_object('already', false, 'granted', granted, 'trial_ends_at', new_end);
end;
$$;
revoke all on function public.submit_feedback(jsonb, integer) from public, anon;
grant execute on function public.submit_feedback(jsonb, integer) to authenticated, service_role;
