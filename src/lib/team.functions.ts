import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PERMISSIONS, PROFILES, teamErrorMessage } from "@/lib/team";

const perm = z.enum(PERMISSIONS);
const profile = z.enum(PROFILES);
const name = z.string().trim().min(1).max(60);

type Rpc = { data: unknown; error: { message?: string; code?: string } | null };
function unwrap<T>(r: Rpc): T {
  if (r.error) {
    // Funções ainda não criadas (SQL pendente) ou erro de regra: sempre uma mensagem segura.
    if (r.error.code === "PGRST202" || r.error.code === "42883") throw new Error("Equipe ainda não está disponível nesta conta.");
    throw new Error(teamErrorMessage(r.error.message));
  }
  return r.data as T;
}

export type TeamMember = { id: string; name: string; profile: string; permissions: string[]; property_ids: string[] | null; email: string; since: string };
export type TeamInvite = { id: string; name: string; profile: string; permissions: string[]; property_ids: string[] | null; expires_at: string };
export type TeamOverview = { seat_limit: number; farms: { id: string; name: string }[]; members: TeamMember[]; invites: TeamInvite[] };

export const getTeamOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TeamOverview> => unwrap<TeamOverview>(await context.supabase.rpc("team_overview")));

export const createTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ name, profile, permissions: z.array(perm).max(PERMISSIONS.length).default([]), property_ids: z.array(z.string().uuid()).max(50).nullable().optional() }).parse(i))
  .handler(async ({ context, data }): Promise<{ token: string }> => {
    const token = unwrap<string>(await context.supabase.rpc("team_create_invite", { _name: data.name, _profile: data.profile, _perms: data.permissions, _props: data.property_ids && data.property_ids.length > 0 ? data.property_ids : null } as any));
    return { token };
  });

export const cancelTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => { unwrap(await context.supabase.rpc("team_cancel_invite", { _id: data.id })); return { ok: true }; });

export const updateTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), name, profile, permissions: z.array(perm).default([]), property_ids: z.array(z.string().uuid()).max(50).nullable().optional() }).parse(i))
  .handler(async ({ context, data }) => {
    unwrap(await context.supabase.rpc("team_update_member", { _id: data.id, _name: data.name, _profile: data.profile, _perms: data.permissions, _props: data.property_ids && data.property_ids.length > 0 ? data.property_ids : null, _set_props: data.property_ids !== undefined } as any));
    return { ok: true };
  });

export const removeTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => { unwrap(await context.supabase.rpc("team_remove_member", { _id: data.id })); return { ok: true }; });

export const acceptTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ token: z.string().min(20).max(200) }).parse(i))
  .handler(async ({ context, data }) => unwrap<{ name: string; profile: string; permissions: string[] }>(await context.supabase.rpc("team_accept_invite", { _token: data.token })));

export type MyTeam =
  | { is_member: false }
  | {
      is_member: true; owner_id: string; name: string; profile: string; permissions: string[];
      activities: string[] | null; owner_plan: string | null; owner_status: string | null;
      owner_trial_ends_at: string | null; owner_period_ends_at: string | null;
    };

/** Falha silenciosa: se o SQL ainda não foi rodado, a conta é tratada como dona (comportamento de sempre). */
export const getMyTeam = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyTeam> => {
    const r = await context.supabase.rpc("my_team");
    if (r.error || !r.data) return { is_member: false };
    return r.data as unknown as MyTeam;
  });

export type TeamOptions = {
  farms: { id: string; name: string; activity: string | null }[];
  fields: { id: string; name: string; crop: string; property_id: string }[];
  lots: { id: string; name: string; property_id: string | null; remaining?: number }[];
};

export const getTeamOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TeamOptions> => unwrap<TeamOptions>(await context.supabase.rpc("team_options")));

/** Nomes de quem lança na conta (para mostrar "lançado por"). Falha silenciosa: sem equipe, lista vazia. */
export const getTeamActors = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ user_id: string; name: string }[]> => {
    const r = await context.supabase.rpc("team_actors");
    if (r.error || !Array.isArray(r.data)) return [];
    return r.data as { user_id: string; name: string }[];
  });

export type TeamActivity = { name: string; costs_count: number; costs_amount: number; sales_count: number; sales_amount: number; last_at: string | null };

/** Resumo do que a equipe lançou nos últimos 7 dias. Falha silenciosa (SQL ainda não rodado = lista vazia). */
export const getTeamActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TeamActivity[]> => {
    const r = await context.supabase.rpc("team_activity", { _days: 7 });
    if (r.error || !Array.isArray(r.data)) return [];
    return (r.data as TeamActivity[]).map((a) => ({ ...a, costs_amount: Number(a.costs_amount), sales_amount: Number(a.sales_amount) }));
  });
