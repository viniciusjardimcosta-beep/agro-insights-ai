-- Cancelar convite inexistente passa a dizer "convite" (antes dizia "pessoa").
create or replace function public.team_cancel_invite(_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.team_invites where id = _id and owner_id = auth.uid() and used_at is null;
  if not found then raise exception 'invite_not_found'; end if;
end $$;
revoke all on function public.team_cancel_invite(uuid) from public, anon;
grant execute on function public.team_cancel_invite(uuid) to authenticated;
