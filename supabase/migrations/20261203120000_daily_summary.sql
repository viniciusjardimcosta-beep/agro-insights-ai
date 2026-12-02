-- Resumo diário por e-mail (opcional, desligado por padrão). Só o dono liga/desliga o próprio resumo.
create table if not exists public.daily_summary_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.daily_summary_prefs enable row level security;
drop policy if exists "daily_summary_prefs_own" on public.daily_summary_prefs;
create policy "daily_summary_prefs_own" on public.daily_summary_prefs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Registro do que já foi enviado (evita e-mail em duplicidade se o agendador rodar duas vezes). Só o servidor escreve.
create table if not exists public.daily_summary_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.daily_summary_log enable row level security;
-- sem políticas: ninguém (além do servidor com chave de serviço) lê ou escreve.
