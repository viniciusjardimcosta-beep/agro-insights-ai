-- EQUIPE (C2): my_team passa a informar se o dono é administrador (acesso total), para a foto do funcionário.
create or replace function public.my_team() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  m public.team_members;
  s public.subscriptions;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into m from public.team_members where member_id = uid;
  if not found then return jsonb_build_object('is_member', false); end if;
  select * into s from public.subscriptions where user_id = m.owner_id;
  return jsonb_build_object(
    'is_member', true, 'owner_id', m.owner_id, 'name', m.display_name, 'profile', m.profile,
    'permissions', m.permissions,
    'activities', (select to_jsonb(p.activities) from public.profiles p where p.id = m.owner_id),
    'owner_plan', s.plan_code, 'owner_status', s.status,
    'owner_trial_ends_at', s.trial_ends_at, 'owner_period_ends_at', s.current_period_ends_at,
    'owner_is_admin', exists (select 1 from public.user_roles r where r.user_id = m.owner_id and r.role = 'admin')
  );
end $$;
revoke all on function public.my_team() from public, anon;
grant execute on function public.my_team() to authenticated;
