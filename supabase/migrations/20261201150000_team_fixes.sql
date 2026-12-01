-- EQUIPE: correções do reteste (Fase 1)
-- 1) Só o dono remove pessoas da equipe (funcionário não sai por fora do app sem o dono saber).
-- 2) Cancelar convite / remover pessoa avisam quando nada foi feito (antes respondiam "ok" sem efeito).
-- 3) created_at e created_by dos lançamentos não mudam mais (impedia estender a janela de 7 dias).
-- 4) Nomes de quem lançou, para o dono ver "lançado por" nas telas.

create or replace function public.team_remove_member(_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.team_members where id = _id and owner_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;

create or replace function public.team_cancel_invite(_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.team_invites where id = _id and owner_id = auth.uid() and used_at is null;
  if not found then raise exception 'not_found'; end if;
end $$;

create or replace function public.team_freeze_origin() returns trigger
language plpgsql as $$
begin
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['costs','cattle_costs','cattle_sales','cattle_losses','crop_sales'] loop
    execute format('drop trigger if exists trg_freeze_origin on public.%I', t);
    execute format('create trigger trg_freeze_origin before update on public.%I for each row execute function public.team_freeze_origin()', t);
  end loop;
end $$;

-- Quem lançou: nomes (da equipe) por login. O dono entra como "Você" na tela, então não precisa estar na lista.
create or replace function public.team_actors() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', m.member_id, 'name', m.display_name)), '[]'::jsonb)
  from public.team_members m where m.owner_id = auth.uid()
$$;

revoke all on function public.team_remove_member(uuid), public.team_cancel_invite(uuid), public.team_actors() from public, anon;
grant execute on function public.team_remove_member(uuid), public.team_cancel_invite(uuid), public.team_actors() to authenticated;
