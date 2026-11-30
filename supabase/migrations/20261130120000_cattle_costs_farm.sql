-- Custo geral da pecuária (sem lote) pode pertencer a uma fazenda: cerca, trator, roçada de uma fazenda só.
-- Custos gerais antigos ficam sem fazenda (aparecem em "Todas as fazendas"), nada se perde.
alter table public.cattle_costs
  add column if not exists property_id uuid references public.properties(id) on delete set null;
create index if not exists cattle_costs_property_idx on public.cattle_costs(property_id);
