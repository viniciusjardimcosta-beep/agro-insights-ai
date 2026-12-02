-- Pecuária: pesagens (para o ganho de peso por dia, GMD) e vínculo do lote com o talhão (ILP). Tudo por usuário, com RLS.
create table if not exists public.cattle_weighings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lot_id uuid not null references public.cattle_lots(id) on delete cascade,
  date date not null,
  avg_weight_kg numeric not null check (avg_weight_kg > 0 and avg_weight_kg <= 2000),
  notes text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.cattle_weighings to authenticated;
grant all on public.cattle_weighings to service_role;
alter table public.cattle_weighings enable row level security;
drop policy if exists "cattle_weighings_all_own" on public.cattle_weighings;
create policy "cattle_weighings_all_own" on public.cattle_weighings for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists cattle_weighings_lot_idx on public.cattle_weighings(lot_id, date);
create index if not exists cattle_weighings_user_idx on public.cattle_weighings(user_id);

-- ILP: em qual talhão o lote está pastando (opcional). Se o talhão for apagado, o lote só perde o vínculo.
alter table public.cattle_lots
  add column if not exists field_id uuid references public.fields(id) on delete set null;
create index if not exists cattle_lots_field_idx on public.cattle_lots(field_id);
