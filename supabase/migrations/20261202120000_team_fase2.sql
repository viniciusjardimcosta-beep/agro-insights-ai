-- EQUIPE — FASE 2: limite por fazenda + resumo de atividade para o dono.
-- property_ids = lista de fazendas em que a pessoa pode lançar. NULL = todas as fazendas (como era na Fase 1).

alter table public.team_members add column if not exists property_ids uuid[];
alter table public.team_invites add column if not exists property_ids uuid[];

-- ============ Escopo ============
create or replace function public.team_scope_ok(_owner uuid, _property uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.team_members m
    where m.member_id = auth.uid() and m.owner_id = _owner
      and (m.property_ids is null or (_property is not null and _property = any(m.property_ids))))
$$;
create or replace function public.team_field_prop(_id uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select property_id from public.fields where id = _id
$$;
create or replace function public.team_lot_prop(_id uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select property_id from public.cattle_lots where id = _id
$$;

-- O funcionário só amarra lançamentos a talhões/lotes/fazendas DO DONO e dentro da fazenda liberada para ele.
create or replace function public.team_owns_field(_owner uuid, _id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.fields f where f.id = _id and f.user_id = _owner and public.team_scope_ok(_owner, f.property_id))
$$;
create or replace function public.team_owns_lot(_owner uuid, _id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.cattle_lots l where l.id = _id and l.user_id = _owner and public.team_scope_ok(_owner, l.property_id))
$$;
create or replace function public.team_owns_property(_owner uuid, _id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.properties p where p.id = _id and p.user_id = _owner and public.team_scope_ok(_owner, p.id))
$$;
revoke all on function public.team_scope_ok(uuid, uuid), public.team_field_prop(uuid), public.team_lot_prop(uuid) from public, anon;
grant execute on function public.team_scope_ok(uuid, uuid), public.team_field_prop(uuid), public.team_lot_prop(uuid) to authenticated;

-- ============ Leitura dos lançamentos: só dentro das fazendas liberadas ============
drop policy if exists "costs_team_select" on public.costs;
create policy "costs_team_select" on public.costs for select to authenticated
  using ((public.team_can(user_id, 'ver_lancamentos') and public.team_scope_ok(user_id, public.team_field_prop(field_id)))
         or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "cattle_costs_team_select" on public.cattle_costs;
create policy "cattle_costs_team_select" on public.cattle_costs for select to authenticated
  using ((public.team_can(user_id, 'ver_lancamentos')
          and public.team_scope_ok(user_id, coalesce(property_id, public.team_lot_prop(lot_id))))
         or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "cattle_sales_team_select" on public.cattle_sales;
create policy "cattle_sales_team_select" on public.cattle_sales for select to authenticated
  using ((public.team_can(user_id, 'ver_lancamentos') and public.team_scope_ok(user_id, public.team_lot_prop(lot_id)))
         or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "cattle_losses_team_select" on public.cattle_losses;
create policy "cattle_losses_team_select" on public.cattle_losses for select to authenticated
  using ((public.team_can(user_id, 'ver_lancamentos') and public.team_scope_ok(user_id, public.team_lot_prop(lot_id)))
         or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "crop_sales_team_select" on public.crop_sales;
create policy "crop_sales_team_select" on public.crop_sales for select to authenticated
  using ((public.team_can(user_id, 'ver_lancamentos') and public.team_scope_ok(user_id, public.team_field_prop(field_id)))
         or (created_by = auth.uid() and public.team_is_member_of(user_id)));

-- Custo de gado sem lote e sem fazenda só vale para quem não tem limite por fazenda.
drop policy if exists "cattle_costs_team_insert" on public.cattle_costs;
create policy "cattle_costs_team_insert" on public.cattle_costs for insert to authenticated
  with check (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos')
    and (lot_id is not null or property_id is not null or public.team_scope_ok(user_id, null))
    and (lot_id is null or public.team_owns_lot(user_id, lot_id))
    and (property_id is null or public.team_owns_property(user_id, property_id)));
drop policy if exists "cattle_costs_team_update" on public.cattle_costs;
create policy "cattle_costs_team_update" on public.cattle_costs for update to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos') and created_at > now() - interval '7 days'))
  with check (public.team_is_member_of(user_id)
    and (lot_id is not null or property_id is not null or public.team_scope_ok(user_id, null))
    and (lot_id is null or public.team_owns_lot(user_id, lot_id))
    and (property_id is null or public.team_owns_property(user_id, property_id))
    and (public.team_can(user_id, 'editar_alheios') or created_by = auth.uid()));

-- ============ Leitura de cadastros e resultados (só leitura) ============
drop policy if exists "properties_team_select" on public.properties;
create policy "properties_team_select" on public.properties for select to authenticated
  using ((public.team_can(user_id, 'ver_resultados') or public.team_can(user_id, 'editar_cadastros')) and public.team_scope_ok(user_id, id));
drop policy if exists "fields_team_select" on public.fields;
create policy "fields_team_select" on public.fields for select to authenticated
  using ((public.team_can(user_id, 'ver_resultados') or public.team_can(user_id, 'editar_cadastros')) and public.team_scope_ok(user_id, property_id));
drop policy if exists "cattle_lots_team_select" on public.cattle_lots;
create policy "cattle_lots_team_select" on public.cattle_lots for select to authenticated
  using ((public.team_can(user_id, 'ver_resultados') or public.team_can(user_id, 'editar_cadastros')) and public.team_scope_ok(user_id, property_id));
-- Preços e resultados valem para a conta toda: quem tem limite por fazenda não os enxerga.
drop policy if exists "prices_team_select" on public.prices;
create policy "prices_team_select" on public.prices for select to authenticated
  using ((public.team_can(user_id, 'ver_resultados') or public.team_can(user_id, 'editar_cadastros')) and public.team_scope_ok(user_id, null));
do $$
declare t text;
begin
  foreach t in array array['diagnostics','simulated_scenarios','intelligence_alerts','cattle_lot_photos'] loop
    execute format('drop policy if exists %I on public.%I', t || '_team_select', t);
    execute format($f$create policy %I on public.%I for select to authenticated
      using (public.team_can(user_id, 'ver_resultados') and public.team_scope_ok(user_id, null))$f$, t || '_team_select', t);
  end loop;
end $$;

-- ============ Funções do dono ============
drop function if exists public.team_create_invite(text, text, text[]);
create or replace function public.team_create_invite(_name text, _profile text, _perms text[], _props uuid[] default null)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  perms text[];
  props uuid[];
  token text;
  used integer;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.team_members where member_id = uid) then raise exception 'member_cannot_invite'; end if;
  if _name is null or char_length(trim(_name)) not between 1 and 60 then raise exception 'invalid_name'; end if;
  perms := public.team_profile_perms(_profile, _perms);
  if perms is null then raise exception 'invalid_profile'; end if;
  if _profile = 'personalizado' and cardinality(perms) = 0 then raise exception 'empty_permissions'; end if;
  if _props is not null and cardinality(_props) > 0 then
    select array_agg(distinct x) into props from unnest(_props) x;
    if exists (select 1 from unnest(props) x where not exists (select 1 from public.properties p where p.id = x and p.user_id = uid)) then
      raise exception 'invalid_property';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team:' || uid::text, 0));
  select (select count(*) from public.team_members where owner_id = uid)
       + (select count(*) from public.team_invites where owner_id = uid and used_at is null and expires_at > now())
    into used;
  if used >= public.team_seat_limit(uid) then raise exception 'seat_limit'; end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.team_invites (owner_id, token_hash, display_name, profile, permissions, property_ids, expires_at)
  values (uid, encode(sha256(convert_to(token, 'UTF8')), 'hex'), trim(_name), _profile, perms, props, now() + interval '7 days');
  return token;
end $$;

-- _set_props = false mantém as fazendas como estão (compatível com versões antigas do app).
drop function if exists public.team_update_member(uuid, text, text, text[]);
create or replace function public.team_update_member(_id uuid, _name text, _profile text, _perms text[],
                                                      _props uuid[] default null, _set_props boolean default false)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare perms text[]; props uuid[];
begin
  if _name is null or char_length(trim(_name)) not between 1 and 60 then raise exception 'invalid_name'; end if;
  perms := public.team_profile_perms(_profile, _perms);
  if perms is null then raise exception 'invalid_profile'; end if;
  if _profile = 'personalizado' and cardinality(perms) = 0 then raise exception 'empty_permissions'; end if;
  if _set_props and _props is not null and cardinality(_props) > 0 then
    select array_agg(distinct x) into props from unnest(_props) x;
    if exists (select 1 from unnest(props) x where not exists (select 1 from public.properties p where p.id = x and p.user_id = auth.uid())) then
      raise exception 'invalid_property';
    end if;
  end if;
  update public.team_members set display_name = trim(_name), profile = _profile, permissions = perms,
         property_ids = case when _set_props then props else property_ids end
   where id = _id and owner_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;

create or replace function public.team_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'seat_limit', public.team_seat_limit(uid),
    'farms', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
      from public.properties p where p.user_id = uid), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.display_name, 'profile', m.profile, 'permissions', m.permissions,
        'property_ids', m.property_ids, 'email', u.email, 'since', m.created_at) order by m.created_at)
      from public.team_members m join auth.users u on u.id = m.member_id where m.owner_id = uid), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.display_name, 'profile', i.profile, 'permissions', i.permissions,
        'property_ids', i.property_ids, 'expires_at', i.expires_at) order by i.created_at)
      from public.team_invites i where i.owner_id = uid and i.used_at is null and i.expires_at > now()), '[]'::jsonb)
  );
end $$;

-- Resumo do que cada pessoa lançou nos últimos dias (1 a 90).
create or replace function public.team_activity(_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); since timestamptz;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  since := now() - make_interval(days => greatest(1, least(coalesce(_days, 7), 90)));
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'name', m.display_name, 'costs_count', c.n, 'costs_amount', c.total,
      'sales_count', s.n, 'sales_amount', s.total, 'last_at', greatest(c.last, s.last)) order by m.created_at)
    from public.team_members m
    cross join lateral (
      select count(*) n, coalesce(sum(a), 0) total, max(t) last from (
        select amount a, created_at t from public.costs where user_id = uid and created_by = m.member_id and created_at >= since
        union all
        select amount, created_at from public.cattle_costs where user_id = uid and created_by = m.member_id and created_at >= since) x) c
    cross join lateral (
      select count(*) n, coalesce(sum(a), 0) total, max(t) last from (
        select amount a, created_at t from public.crop_sales where user_id = uid and created_by = m.member_id and created_at >= since
        union all
        select amount, created_at from public.cattle_sales where user_id = uid and created_by = m.member_id and created_at >= since) y) s
    where m.owner_id = uid), '[]'::jsonb);
end $$;

-- ============ Funções do funcionário ============
create or replace function public.team_accept_invite(_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  inv public.team_invites;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into inv from public.team_invites
   where token_hash = encode(sha256(convert_to(coalesce(_token, ''), 'UTF8')), 'hex')
     and used_at is null and expires_at > now() for update;
  if not found then raise exception 'invite_invalid'; end if;
  if inv.owner_id = uid then raise exception 'own_invite'; end if;
  if exists (select 1 from public.team_members where member_id = uid) then raise exception 'already_member'; end if;
  if exists (select 1 from public.team_members where owner_id = uid) then raise exception 'is_owner_of_team'; end if;
  if exists (select 1 from public.properties where user_id = uid) or exists (select 1 from public.cattle_lots where user_id = uid) then
    raise exception 'has_own_data';
  end if;
  insert into public.team_members (owner_id, member_id, display_name, profile, permissions, property_ids)
  values (inv.owner_id, uid, inv.display_name, inv.profile, inv.permissions, inv.property_ids);
  update public.team_invites set used_at = now(), used_by = uid where id = inv.id;
  return jsonb_build_object('name', inv.display_name, 'profile', inv.profile, 'permissions', inv.permissions);
end $$;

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
    'permissions', m.permissions, 'property_ids', m.property_ids,
    'activities', (select to_jsonb(p.activities) from public.profiles p where p.id = m.owner_id),
    'owner_plan', s.plan_code, 'owner_status', s.status,
    'owner_trial_ends_at', s.trial_ends_at, 'owner_period_ends_at', s.current_period_ends_at,
    'owner_is_admin', exists (select 1 from public.user_roles r where r.user_id = m.owner_id and r.role = 'admin')
  );
end $$;

create or replace function public.team_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.team_members;
begin
  select * into m from public.team_members where member_id = auth.uid();
  if not found then raise exception 'not_member'; end if;
  return jsonb_build_object(
    'farms', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'activity', p.activity) order by p.name)
        from public.properties p where p.user_id = m.owner_id and (m.property_ids is null or p.id = any(m.property_ids))), '[]'::jsonb),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'crop', f.crop, 'property_id', f.property_id) order by f.name)
        from public.fields f where f.user_id = m.owner_id and (m.property_ids is null or f.property_id = any(m.property_ids))), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'property_id', l.property_id,
        'remaining', l.head_count
          - coalesce((select sum(s.head_count) from public.cattle_sales s where s.lot_id = l.id), 0)
          - coalesce((select sum(x.head_count) from public.cattle_losses x where x.lot_id = l.id), 0)) order by l.name)
        from public.cattle_lots l where l.user_id = m.owner_id and (m.property_ids is null or l.property_id = any(m.property_ids))), '[]'::jsonb)
  );
end $$;

-- Venda e baixa de gado: também respeitam a fazenda liberada.
create or replace function public.team_add_cattle_sale(_lot uuid, _date date, _head integer, _arrobas numeric, _amount numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare lot public.cattle_lots; left_heads integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into lot from public.cattle_lots where id = _lot for update;
  if not found or not public.team_can(lot.user_id, 'lancar_vendas') or not public.team_scope_ok(lot.user_id, lot.property_id) then
    raise exception 'not_allowed';
  end if;
  if _date is null or _head is null or _head < 1 or _amount is null or _amount <= 0 or (_arrobas is not null and _arrobas <= 0) then
    raise exception 'invalid_value';
  end if;
  left_heads := lot.head_count
    - coalesce((select sum(head_count) from public.cattle_sales where lot_id = _lot), 0)
    - coalesce((select sum(head_count) from public.cattle_losses where lot_id = _lot), 0);
  if _head > left_heads then raise exception 'no_heads'; end if;
  insert into public.cattle_sales (user_id, lot_id, date, head_count, arrobas, amount, created_by)
  values (lot.user_id, _lot, _date, _head, _arrobas, round(_amount, 2), auth.uid());
end $$;

create or replace function public.team_add_cattle_loss(_lot uuid, _date date, _head integer, _cause text, _notes text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare lot public.cattle_lots; left_heads integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into lot from public.cattle_lots where id = _lot for update;
  if not found or not public.team_can(lot.user_id, 'lancar_vendas') or not public.team_scope_ok(lot.user_id, lot.property_id) then
    raise exception 'not_allowed';
  end if;
  if _date is null or _head is null or _head < 1 or (_cause is not null and _cause not in ('morte','roubo','sumico','outro'))
     or (_notes is not null and char_length(_notes) > 300) then
    raise exception 'invalid_value';
  end if;
  left_heads := lot.head_count
    - coalesce((select sum(head_count) from public.cattle_sales where lot_id = _lot), 0)
    - coalesce((select sum(head_count) from public.cattle_losses where lot_id = _lot), 0);
  if _head > left_heads then raise exception 'no_heads'; end if;
  insert into public.cattle_losses (user_id, lot_id, date, head_count, cause, notes, created_by)
  values (lot.user_id, _lot, _date, _head, _cause, nullif(trim(_notes), ''), auth.uid());
end $$;

revoke all on function
  public.team_create_invite(text, text, text[], uuid[]), public.team_update_member(uuid, text, text, text[], uuid[], boolean),
  public.team_overview(), public.team_activity(integer), public.team_accept_invite(text), public.my_team(), public.team_options(),
  public.team_add_cattle_sale(uuid, date, integer, numeric, numeric), public.team_add_cattle_loss(uuid, date, integer, text, text)
  from public, anon;
grant execute on function
  public.team_create_invite(text, text, text[], uuid[]), public.team_update_member(uuid, text, text, text[], uuid[], boolean),
  public.team_overview(), public.team_activity(integer), public.team_accept_invite(text), public.my_team(), public.team_options(),
  public.team_add_cattle_sale(uuid, date, integer, numeric, numeric), public.team_add_cattle_loss(uuid, date, integer, text, text)
  to authenticated;
