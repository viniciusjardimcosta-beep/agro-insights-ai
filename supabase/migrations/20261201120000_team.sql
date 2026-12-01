-- EQUIPE E PERMISSÕES (fase 1)
-- O dono (patrão) convida pessoas com login próprio e escolhe o que cada uma pode fazer.
-- Os dados continuam sendo do dono (user_id = dono); o funcionário age sobre eles por permissão.
-- As políticas abaixo são ADICIONAIS (permissivas): o que o dono já podia continua igual.

-- ============ Colunas "lançado por" ============
alter table public.costs          add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;
alter table public.cattle_costs   add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;
alter table public.cattle_sales   add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;
alter table public.cattle_losses  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;

-- ============ Venda de safra (lavoura) ============
create table if not exists public.crop_sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  field_id uuid not null references public.fields(id) on delete cascade,
  date date not null default current_date,
  bags numeric not null check (bags > 0),
  price_per_bag numeric not null check (price_per_bag >= 0),
  amount numeric not null check (amount >= 0),
  buyer text check (buyer is null or char_length(buyer) <= 120),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crop_sales_user_idx on public.crop_sales(user_id, date desc);
alter table public.crop_sales enable row level security;
drop policy if exists "crop_sales_all_own" on public.crop_sales;
create policy "crop_sales_all_own" on public.crop_sales for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============ Equipe ============
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  profile text not null default 'lancador' check (profile in ('lancador','gerente','contador','socio','personalizado')),
  permissions text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint team_members_not_self check (owner_id <> member_id),
  constraint team_members_one_owner unique (member_id)
);
create index if not exists team_members_owner_idx on public.team_members(owner_id);
alter table public.team_members enable row level security;
revoke all on public.team_members from anon, authenticated;
grant select on public.team_members to authenticated;
drop policy if exists "team_members_select" on public.team_members;
create policy "team_members_select" on public.team_members for select to authenticated
  using (owner_id = auth.uid() or member_id = auth.uid());

create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  display_name text not null check (char_length(display_name) between 1 and 60),
  profile text not null check (profile in ('lancador','gerente','contador','socio','personalizado')),
  permissions text[] not null default '{}',
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists team_invites_owner_idx on public.team_invites(owner_id);
alter table public.team_invites enable row level security;
revoke all on public.team_invites from anon, authenticated;  -- só pelas funções abaixo

-- ============ Permissões ============
create or replace function public.team_all_perms() returns text[]
language sql immutable as $$
  select array['lancar_custos','importar_planilha','lancar_vendas','ver_lancamentos','ver_resultados','usar_ia','editar_cadastros','editar_alheios']
$$;

-- Valida e completa as dependências (quem vê resultados vê lançamentos, etc.).
create or replace function public.team_normalize_perms(_in text[]) returns text[]
language plpgsql immutable as $$
declare p text[] := coalesce(_in, '{}'); x text;
begin
  foreach x in array p loop
    if not (x = any(public.team_all_perms())) then raise exception 'invalid_permission'; end if;
  end loop;
  if 'ver_resultados' = any(p) then p := p || array['ver_lancamentos']; end if;
  if 'editar_alheios' = any(p) then p := p || array['ver_lancamentos']; end if;
  if 'importar_planilha' = any(p) then p := p || array['lancar_custos']; end if;
  return array(select distinct u from unnest(p) as u order by u);
end $$;

create or replace function public.team_profile_perms(_profile text, _custom text[]) returns text[]
language plpgsql immutable as $$
begin
  if _profile is null or _profile not in ('lancador','gerente','contador','socio','personalizado') then return null; end if;
  return public.team_normalize_perms(case _profile
    when 'lancador' then array['lancar_custos','lancar_vendas']
    when 'gerente'  then array['lancar_custos','importar_planilha','lancar_vendas','ver_lancamentos','usar_ia','editar_cadastros','editar_alheios']
    when 'contador' then array['ver_lancamentos','ver_resultados']
    when 'socio'    then public.team_all_perms()
    else coalesce(_custom, '{}') end);
end $$;

-- Limite de pessoas por conta (ajustar aqui quando houver plano com mais vagas).
create or replace function public.team_seat_limit(_owner uuid) returns integer
language sql immutable as $$ select 2 $$;

-- ============ Funções usadas pelas políticas ============
create or replace function public.team_can(_owner uuid, _perm text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.team_members m
    where m.member_id = auth.uid() and m.owner_id = _owner and _perm = any(m.permissions))
$$;
create or replace function public.team_is_member_of(_owner uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.team_members m where m.member_id = auth.uid() and m.owner_id = _owner)
$$;
-- O funcionário só pode amarrar lançamentos a talhões/lotes/fazendas DO DONO.
create or replace function public.team_owns_field(_owner uuid, _id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.fields f where f.id = _id and f.user_id = _owner)
$$;
create or replace function public.team_owns_lot(_owner uuid, _id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.cattle_lots l where l.id = _id and l.user_id = _owner)
$$;
create or replace function public.team_owns_property(_owner uuid, _id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.properties p where p.id = _id and p.user_id = _owner)
$$;
revoke all on function public.team_can(uuid, text), public.team_is_member_of(uuid),
  public.team_owns_field(uuid, uuid), public.team_owns_lot(uuid, uuid), public.team_owns_property(uuid, uuid)
  from public, anon;
grant execute on function public.team_can(uuid, text), public.team_is_member_of(uuid),
  public.team_owns_field(uuid, uuid), public.team_owns_lot(uuid, uuid), public.team_owns_property(uuid, uuid)
  to authenticated;

-- ============ Políticas: lançamentos ============
-- Ler: todos os lançamentos (ver_lancamentos) ou só os que a própria pessoa lançou.
-- Criar: com a permissão certa, sempre como "lançado por" ela mesma e só em itens do dono.
-- Mudar/apagar: os próprios (até 7 dias) ou, com editar_alheios, qualquer um.

-- costs
drop policy if exists "costs_team_select" on public.costs;
create policy "costs_team_select" on public.costs for select to authenticated
  using (public.team_can(user_id, 'ver_lancamentos') or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "costs_team_insert" on public.costs;
create policy "costs_team_insert" on public.costs for insert to authenticated
  with check (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos') and public.team_owns_field(user_id, field_id));
drop policy if exists "costs_team_update" on public.costs;
create policy "costs_team_update" on public.costs for update to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos') and created_at > now() - interval '7 days'))
  with check (public.team_is_member_of(user_id) and public.team_owns_field(user_id, field_id)
         and (public.team_can(user_id, 'editar_alheios') or created_by = auth.uid()));
drop policy if exists "costs_team_delete" on public.costs;
create policy "costs_team_delete" on public.costs for delete to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos') and created_at > now() - interval '7 days'));

-- cattle_costs
drop policy if exists "cattle_costs_team_select" on public.cattle_costs;
create policy "cattle_costs_team_select" on public.cattle_costs for select to authenticated
  using (public.team_can(user_id, 'ver_lancamentos') or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "cattle_costs_team_insert" on public.cattle_costs;
create policy "cattle_costs_team_insert" on public.cattle_costs for insert to authenticated
  with check (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos')
    and (lot_id is null or public.team_owns_lot(user_id, lot_id))
    and (property_id is null or public.team_owns_property(user_id, property_id)));
drop policy if exists "cattle_costs_team_update" on public.cattle_costs;
create policy "cattle_costs_team_update" on public.cattle_costs for update to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos') and created_at > now() - interval '7 days'))
  with check (public.team_is_member_of(user_id)
    and (lot_id is null or public.team_owns_lot(user_id, lot_id))
    and (property_id is null or public.team_owns_property(user_id, property_id))
    and (public.team_can(user_id, 'editar_alheios') or created_by = auth.uid()));
drop policy if exists "cattle_costs_team_delete" on public.cattle_costs;
create policy "cattle_costs_team_delete" on public.cattle_costs for delete to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_custos') and created_at > now() - interval '7 days'));

-- cattle_sales, cattle_losses (venda e baixa de gado: permissão lancar_vendas)
drop policy if exists "cattle_sales_team_select" on public.cattle_sales;
create policy "cattle_sales_team_select" on public.cattle_sales for select to authenticated
  using (public.team_can(user_id, 'ver_lancamentos') or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "cattle_sales_team_insert" on public.cattle_sales;
create policy "cattle_sales_team_insert" on public.cattle_sales for insert to authenticated
  with check (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and public.team_owns_lot(user_id, lot_id));
drop policy if exists "cattle_sales_team_update" on public.cattle_sales;
create policy "cattle_sales_team_update" on public.cattle_sales for update to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and created_at > now() - interval '7 days'))
  with check (public.team_is_member_of(user_id) and public.team_owns_lot(user_id, lot_id)
    and (public.team_can(user_id, 'editar_alheios') or created_by = auth.uid()));
drop policy if exists "cattle_sales_team_delete" on public.cattle_sales;
create policy "cattle_sales_team_delete" on public.cattle_sales for delete to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and created_at > now() - interval '7 days'));

drop policy if exists "cattle_losses_team_select" on public.cattle_losses;
create policy "cattle_losses_team_select" on public.cattle_losses for select to authenticated
  using (public.team_can(user_id, 'ver_lancamentos') or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "cattle_losses_team_insert" on public.cattle_losses;
create policy "cattle_losses_team_insert" on public.cattle_losses for insert to authenticated
  with check (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and public.team_owns_lot(user_id, lot_id));
drop policy if exists "cattle_losses_team_update" on public.cattle_losses;
create policy "cattle_losses_team_update" on public.cattle_losses for update to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and created_at > now() - interval '7 days'))
  with check (public.team_is_member_of(user_id) and public.team_owns_lot(user_id, lot_id)
    and (public.team_can(user_id, 'editar_alheios') or created_by = auth.uid()));
drop policy if exists "cattle_losses_team_delete" on public.cattle_losses;
create policy "cattle_losses_team_delete" on public.cattle_losses for delete to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and created_at > now() - interval '7 days'));

-- crop_sales (venda de safra)
drop policy if exists "crop_sales_team_select" on public.crop_sales;
create policy "crop_sales_team_select" on public.crop_sales for select to authenticated
  using (public.team_can(user_id, 'ver_lancamentos') or (created_by = auth.uid() and public.team_is_member_of(user_id)));
drop policy if exists "crop_sales_team_insert" on public.crop_sales;
create policy "crop_sales_team_insert" on public.crop_sales for insert to authenticated
  with check (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and public.team_owns_field(user_id, field_id));
drop policy if exists "crop_sales_team_update" on public.crop_sales;
create policy "crop_sales_team_update" on public.crop_sales for update to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and created_at > now() - interval '7 days'))
  with check (public.team_is_member_of(user_id) and public.team_owns_field(user_id, field_id)
    and (public.team_can(user_id, 'editar_alheios') or created_by = auth.uid()));
drop policy if exists "crop_sales_team_delete" on public.crop_sales;
create policy "crop_sales_team_delete" on public.crop_sales for delete to authenticated
  using (public.team_can(user_id, 'editar_alheios')
         or (created_by = auth.uid() and public.team_can(user_id, 'lancar_vendas') and created_at > now() - interval '7 days'));

-- ============ Políticas: ler cadastros e resultados (só leitura nesta fase) ============
-- Cadastros (fazendas, talhões, preços, lotes): quem vê resultados ou edita cadastros.
-- Escrever nesses cadastros fica para a fase 1b (permissão editar_cadastros já existe, ainda sem efeito de escrita).
do $$
declare t text;
begin
  foreach t in array array['properties','fields','prices','cattle_lots'] loop
    execute format('drop policy if exists %I on public.%I', t || '_team_select', t);
    execute format($f$create policy %I on public.%I for select to authenticated
      using (public.team_can(user_id, 'ver_resultados') or public.team_can(user_id, 'editar_cadastros'))$f$, t || '_team_select', t);
  end loop;
  foreach t in array array['diagnostics','simulated_scenarios','intelligence_alerts','cattle_lot_photos'] loop
    execute format('drop policy if exists %I on public.%I', t || '_team_select', t);
    execute format($f$create policy %I on public.%I for select to authenticated
      using (public.team_can(user_id, 'ver_resultados'))$f$, t || '_team_select', t);
  end loop;
end $$;

-- ============ Funções do dono ============
create or replace function public.team_create_invite(_name text, _profile text, _perms text[])
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  perms text[];
  token text;
  used integer;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.team_members where member_id = uid) then raise exception 'member_cannot_invite'; end if;
  if _name is null or char_length(trim(_name)) not between 1 and 60 then raise exception 'invalid_name'; end if;
  perms := public.team_profile_perms(_profile, _perms);
  if perms is null then raise exception 'invalid_profile'; end if;
  if _profile = 'personalizado' and cardinality(perms) = 0 then raise exception 'empty_permissions'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team:' || uid::text, 0));
  select (select count(*) from public.team_members where owner_id = uid)
       + (select count(*) from public.team_invites where owner_id = uid and used_at is null and expires_at > now())
    into used;
  if used >= public.team_seat_limit(uid) then raise exception 'seat_limit'; end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.team_invites (owner_id, token_hash, display_name, profile, permissions, expires_at)
  values (uid, encode(sha256(convert_to(token, 'UTF8')), 'hex'), trim(_name), _profile, perms, now() + interval '7 days');
  return token;
end $$;

create or replace function public.team_cancel_invite(_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.team_invites where id = _id and owner_id = auth.uid() and used_at is null
$$;

create or replace function public.team_update_member(_id uuid, _name text, _profile text, _perms text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare perms text[];
begin
  if _name is null or char_length(trim(_name)) not between 1 and 60 then raise exception 'invalid_name'; end if;
  perms := public.team_profile_perms(_profile, _perms);
  if perms is null then raise exception 'invalid_profile'; end if;
  if _profile = 'personalizado' and cardinality(perms) = 0 then raise exception 'empty_permissions'; end if;
  update public.team_members set display_name = trim(_name), profile = _profile, permissions = perms
   where id = _id and owner_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;

-- O dono remove qualquer pessoa da equipe; a pessoa também pode sair por conta própria.
create or replace function public.team_remove_member(_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.team_members where id = _id and (owner_id = auth.uid() or member_id = auth.uid())
$$;

create or replace function public.team_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'seat_limit', public.team_seat_limit(uid),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.display_name, 'profile', m.profile, 'permissions', m.permissions,
        'email', u.email, 'since', m.created_at) order by m.created_at)
      from public.team_members m join auth.users u on u.id = m.member_id where m.owner_id = uid), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.display_name, 'profile', i.profile, 'permissions', i.permissions,
        'expires_at', i.expires_at) order by i.created_at)
      from public.team_invites i where i.owner_id = uid and i.used_at is null and i.expires_at > now()), '[]'::jsonb)
  );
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
  insert into public.team_members (owner_id, member_id, display_name, profile, permissions)
  values (inv.owner_id, uid, inv.display_name, inv.profile, inv.permissions);
  update public.team_invites set used_at = now(), used_by = uid where id = inv.id;
  return jsonb_build_object('name', inv.display_name, 'profile', inv.profile, 'permissions', inv.permissions);
end $$;

-- Quem sou eu na equipe? (is_member=false para donos). Traz o necessário para montar o app do funcionário.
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
    'owner_trial_ends_at', s.trial_ends_at, 'owner_period_ends_at', s.current_period_ends_at
  );
end $$;

-- Nomes de fazendas, talhões e lotes do dono (sem valores), para o funcionário escolher onde lançar.
create or replace function public.team_options() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.team_members;
begin
  select * into m from public.team_members where member_id = auth.uid();
  if not found then raise exception 'not_member'; end if;
  return jsonb_build_object(
    'farms', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'activity', p.activity) order by p.name)
        from public.properties p where p.user_id = m.owner_id), '[]'::jsonb),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'crop', f.crop, 'property_id', f.property_id) order by f.name)
        from public.fields f where f.user_id = m.owner_id), '[]'::jsonb),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'property_id', l.property_id) order by l.name)
        from public.cattle_lots l where l.user_id = m.owner_id), '[]'::jsonb)
  );
end $$;

revoke all on function
  public.team_create_invite(text, text, text[]), public.team_cancel_invite(uuid),
  public.team_update_member(uuid, text, text, text[]), public.team_remove_member(uuid),
  public.team_overview(), public.team_accept_invite(text), public.my_team(), public.team_options()
  from public, anon;
grant execute on function
  public.team_create_invite(text, text, text[]), public.team_cancel_invite(uuid),
  public.team_update_member(uuid, text, text, text[]), public.team_remove_member(uuid),
  public.team_overview(), public.team_accept_invite(text), public.my_team(), public.team_options()
  to authenticated;
