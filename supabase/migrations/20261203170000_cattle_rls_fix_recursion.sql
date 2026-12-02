-- Conserta o erro "infinite recursion detected in policy for relation cattle_lots" (42P17) que a migração
-- 20261203150000 causou ao criar lote: a política de cattle_lots consultava a própria cattle_lots (matriz do lote).
-- A conferência passa a usar funções SECURITY DEFINER (leem sem reativar as políticas), só com o dono logado.

create or replace function public.owns_lot(_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cattle_lots where id = _id and user_id = auth.uid())
$$;
create or replace function public.owns_field(_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fields where id = _id and user_id = auth.uid())
$$;
create or replace function public.owns_property(_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.properties where id = _id and user_id = auth.uid())
$$;
revoke all on function public.owns_lot(uuid), public.owns_field(uuid), public.owns_property(uuid) from public, anon;
grant execute on function public.owns_lot(uuid), public.owns_field(uuid), public.owns_property(uuid) to authenticated;

-- Lotes (sem consulta à própria tabela)
drop policy if exists "cattle_lots_all_own" on public.cattle_lots;
create policy "cattle_lots_all_own" on public.cattle_lots for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (property_id is null or public.owns_property(property_id))
    and (field_id is null or public.owns_field(field_id))
    and (dam_lot_id is null or public.owns_lot(dam_lot_id))
  );

-- As demais tabelas passam a usar a mesma função (mesmo efeito, sem risco de recursão).
drop policy if exists "cattle_weighings_all_own" on public.cattle_weighings;
create policy "cattle_weighings_all_own" on public.cattle_weighings for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id and public.owns_lot(lot_id));

drop policy if exists "cattle_losses_all_own" on public.cattle_losses;
create policy "cattle_losses_all_own" on public.cattle_losses for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id and public.owns_lot(lot_id));

drop policy if exists "cattle_sales_all_own" on public.cattle_sales;
create policy "cattle_sales_all_own" on public.cattle_sales for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id and public.owns_lot(lot_id));

drop policy if exists "cattle_costs_all_own" on public.cattle_costs;
create policy "cattle_costs_all_own" on public.cattle_costs for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and (lot_id is null or public.owns_lot(lot_id)) and (property_id is null or public.owns_property(property_id)));

drop policy if exists "cattle_lot_photos_all_own" on public.cattle_lot_photos;
create policy "cattle_lot_photos_all_own" on public.cattle_lot_photos for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id and public.owns_lot(lot_id));
