-- Pecuária: o banco passa a conferir que o lote/talhão/fazenda citado em uma gravação é DA PRÓPRIA conta.
-- Antes, a regra só olhava user_id = quem está logado; com o id de um lote de outra conta (difícil de adivinhar,
-- mas possível) dava para gravar linhas "soltas" nele. Não muda nada para o uso normal do app.

-- Pesagens
drop policy if exists "cattle_weighings_all_own" on public.cattle_weighings;
create policy "cattle_weighings_all_own" on public.cattle_weighings for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and exists (select 1 from public.cattle_lots l where l.id = lot_id and l.user_id = auth.uid()));

-- Datas da pesagem: não antes da entrada do lote, não no futuro (1 dia de folga pelo fuso).
create or replace function public.cattle_weighings_check() returns trigger
language plpgsql set search_path = public as $$
declare _entry date;
begin
  select entry_date into _entry from public.cattle_lots where id = new.lot_id;
  if _entry is null then raise exception 'lote_nao_encontrado'; end if;
  if new.date < _entry then raise exception 'pesagem_antes_da_entrada'; end if;
  if new.date > current_date + 1 then raise exception 'pesagem_no_futuro'; end if;
  return new;
end $$;
drop trigger if exists cattle_weighings_check on public.cattle_weighings;
create trigger cattle_weighings_check before insert or update of date, lot_id on public.cattle_weighings
  for each row execute function public.cattle_weighings_check();

-- Baixas, vendas, custos e fotos de lote: mesmo cuidado com o lote citado.
drop policy if exists "cattle_losses_all_own" on public.cattle_losses;
create policy "cattle_losses_all_own" on public.cattle_losses for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and exists (select 1 from public.cattle_lots l where l.id = lot_id and l.user_id = auth.uid()));

drop policy if exists "cattle_sales_all_own" on public.cattle_sales;
create policy "cattle_sales_all_own" on public.cattle_sales for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and exists (select 1 from public.cattle_lots l where l.id = lot_id and l.user_id = auth.uid()));

drop policy if exists "cattle_costs_all_own" on public.cattle_costs;
create policy "cattle_costs_all_own" on public.cattle_costs for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (lot_id is null or exists (select 1 from public.cattle_lots l where l.id = lot_id and l.user_id = auth.uid()))
    and (property_id is null or exists (select 1 from public.properties p where p.id = property_id and p.user_id = auth.uid()))
  );

drop policy if exists "cattle_lot_photos_all_own" on public.cattle_lot_photos;
create policy "cattle_lot_photos_all_own" on public.cattle_lot_photos for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and exists (select 1 from public.cattle_lots l where l.id = lot_id and l.user_id = auth.uid()));

-- Lotes: fazenda, talhão do pasto e lote de matrizes têm que ser da própria conta.
drop policy if exists "cattle_lots_all_own" on public.cattle_lots;
create policy "cattle_lots_all_own" on public.cattle_lots for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (property_id is null or exists (select 1 from public.properties p where p.id = property_id and p.user_id = auth.uid()))
    and (field_id is null or exists (select 1 from public.fields f where f.id = field_id and f.user_id = auth.uid()))
    and (dam_lot_id is null or exists (select 1 from public.cattle_lots d where d.id = dam_lot_id and d.user_id = auth.uid()))
  );
