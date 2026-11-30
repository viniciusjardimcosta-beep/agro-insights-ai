-- Questionário de feedback: quem responde ganha +30 dias de teste grátis (uma vez por conta).
-- O prêmio é dado AQUI, dentro da função, com o relógio do banco: o navegador nunca decide datas.
create table if not exists public.feedback_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  answers jsonb not null,
  nps integer check (nps between 0 and 10),
  bonus_granted boolean not null default false,
  created_at timestamptz not null default now()
);
grant select on public.feedback_responses to authenticated;
grant all on public.feedback_responses to service_role;
alter table public.feedback_responses enable row level security;
create policy feedback_select_own on public.feedback_responses for select to authenticated using (auth.uid() = user_id);
create policy feedback_select_admin on public.feedback_responses for select to authenticated
  using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'));
-- Ninguém grava direto: só pela função abaixo.
revoke insert, update, delete, truncate, references, trigger on public.feedback_responses from anon, authenticated;
revoke all on public.feedback_responses from anon;

create or replace function public.submit_feedback(_answers jsonb, _nps integer)
returns jsonb
language plpgsql
security definer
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
  -- Só quem ainda está no teste (nunca assinou) ganha os dias. Quem já paga responde e não muda nada.
  if found and sub.plan_code = 'trial' then
    new_end := greatest(now() + interval '30 days', coalesce(sub.trial_ends_at, now()));
    update public.subscriptions
      set status = 'trialing', trial_ends_at = new_end, current_period_ends_at = new_end
      where user_id = uid;
    granted := true;
  end if;

  insert into public.feedback_responses (user_id, answers, nps, bonus_granted)
  values (uid, _answers, _nps, granted);

  return jsonb_build_object('already', false, 'granted', granted, 'trial_ends_at', new_end);
end;
$$;
revoke all on function public.submit_feedback(jsonb, integer) from public, anon;
grant execute on function public.submit_feedback(jsonb, integer) to authenticated, service_role;
