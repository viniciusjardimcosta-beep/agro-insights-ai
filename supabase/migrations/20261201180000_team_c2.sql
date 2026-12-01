-- EQUIPE (C2): venda de gado e baixas pelo funcionário, status do lote sempre em dia, lotes com saldo.

-- Status do lote (ativo/vendido) acompanha vendas e baixas sozinho, venha de onde vier (dono ou equipe).
create or replace function public.team_refresh_lot_status() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare lid uuid := coalesce(new.lot_id, old.lot_id);
begin
  update public.cattle_lots l set status = case
    when coalesce((select sum(head_count) from public.cattle_sales where lot_id = lid), 0)
       + coalesce((select sum(head_count) from public.cattle_losses where lot_id = lid), 0) >= l.head_count
    then 'vendido' else 'ativo' end
  where l.id = lid;
  return null;
end $$;

drop trigger if exists trg_refresh_lot_status on public.cattle_sales;
create trigger trg_refresh_lot_status after insert or delete on public.cattle_sales
  for each row execute function public.team_refresh_lot_status();
drop trigger if exists trg_refresh_lot_status on public.cattle_losses;
create trigger trg_refresh_lot_status after insert or delete on public.cattle_losses
  for each row execute function public.team_refresh_lot_status();

-- Funcionário lança venda/baixa só por aqui: confere permissão, dono do lote e saldo de cabeças.
create or replace function public.team_add_cattle_sale(_lot uuid, _date date, _head integer, _arrobas numeric, _amount numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare lot public.cattle_lots; left_heads integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into lot from public.cattle_lots where id = _lot for update;
  if not found or not public.team_can(lot.user_id, 'lancar_vendas') then raise exception 'not_allowed'; end if;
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
  if not found or not public.team_can(lot.user_id, 'lancar_vendas') then raise exception 'not_allowed'; end if;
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

revoke all on function public.team_add_cattle_sale(uuid, date, integer, numeric, numeric),
  public.team_add_cattle_loss(uuid, date, integer, text, text) from public, anon;
grant execute on function public.team_add_cattle_sale(uuid, date, integer, numeric, numeric),
  public.team_add_cattle_loss(uuid, date, integer, text, text) to authenticated;

-- Lotes com saldo de cabeças (para o funcionário escolher o lote certo). Só nomes e quantidades.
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
    'lots', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'property_id', l.property_id,
        'remaining', l.head_count
          - coalesce((select sum(s.head_count) from public.cattle_sales s where s.lot_id = l.id), 0)
          - coalesce((select sum(x.head_count) from public.cattle_losses x where x.lot_id = l.id), 0)) order by l.name)
        from public.cattle_lots l where l.user_id = m.owner_id), '[]'::jsonb)
  );
end $$;
revoke all on function public.team_options() from public, anon;
grant execute on function public.team_options() to authenticated;
