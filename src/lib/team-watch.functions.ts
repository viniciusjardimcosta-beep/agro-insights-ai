import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dbError } from "@/lib/db-utils";

// "O que a equipe lançou": o dono vê, ao abrir o app, o que as pessoas da equipe lançaram desde a última visita
// e pode desfazer um lançamento. Tudo roda com o login do dono (RLS): ninguém mais enxerga isso.

export type TeamWatchEntry = {
  kind: "cost" | "cattle_cost" | "crop_sale" | "cattle_sale" | "cattle_loss";
  id: string; by: string; member_row: string; title: string; where: string; amount: number; created_at: string;
};

const TABLE = { cost: "costs", cattle_cost: "cattle_costs", crop_sale: "crop_sales", cattle_sale: "cattle_sales", cattle_loss: "cattle_losses" } as const;

export const getTeamWatch = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ since: z.string().datetime().optional() }).parse(i ?? {}))
  .handler(async ({ context, data }): Promise<{ entries: TeamWatchEntry[]; members: { row: string; name: string }[]; more: boolean }> => {
    const sb = context.supabase;
    const uid = context.userId;
    const { data: mem, error: me } = await sb.from("team_members").select("id, member_id, display_name").eq("owner_id", uid);
    if (me || !mem || mem.length === 0) return { entries: [], members: [], more: false };
    const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const since = data.since && data.since > week ? data.since : week;
    const q = (t: string, cols: string) => (sb as any).from(t).select(cols).neq("created_by", uid).not("created_by", "is", null).gte("created_at", since).order("created_at", { ascending: false }).limit(60);
    const [c, cc, cs, gs, gl, fields, lots, farms] = await Promise.all([
      q("costs", "id, category, description, amount, field_id, created_by, created_at"),
      q("cattle_costs", "id, category, description, amount, lot_id, property_id, created_by, created_at"),
      q("crop_sales", "id, bags, amount, field_id, created_by, created_at"),
      q("cattle_sales", "id, head_count, amount, lot_id, created_by, created_at"),
      q("cattle_losses", "id, head_count, cause, lot_id, created_by, created_at"),
      sb.from("fields").select("id, name"), sb.from("cattle_lots").select("id, name"), sb.from("properties").select("id, name"),
    ]);
    for (const r of [c, cc, cs, gs, gl]) if (r.error) throw dbError(r.error);
    const names = new Map<string, string>();
    for (const r of [...(fields.data ?? []), ...(lots.data ?? []), ...(farms.data ?? [])]) names.set(r.id, r.name);
    const who = new Map(mem.map((m: any) => [m.member_id as string, m]));
    const out: TeamWatchEntry[] = [];
    const add = (kind: TeamWatchEntry["kind"], r: any, title: string, where: string | null | undefined, amount: number) => {
      const m: any = who.get(r.created_by);
      if (!m) return; // lançamento de quem já saiu da equipe: não entra aqui
      out.push({ kind, id: r.id, by: m.display_name, member_row: m.id, title, where: where ?? "", amount, created_at: r.created_at });
    };
    for (const r of c.data ?? []) add("cost", r, r.description || r.category, names.get(r.field_id), Number(r.amount));
    for (const r of cc.data ?? []) add("cattle_cost", r, r.description || r.category, names.get(r.lot_id ?? r.property_id), Number(r.amount));
    for (const r of cs.data ?? []) add("crop_sale", r, `Venda de ${Number(r.bags)} sacas`, names.get(r.field_id), Number(r.amount));
    for (const r of gs.data ?? []) add("cattle_sale", r, `Venda de ${r.head_count} cab.`, names.get(r.lot_id), Number(r.amount));
    for (const r of gl.data ?? []) add("cattle_loss", r, `Baixa de ${r.head_count} cab.${r.cause ? ` (${r.cause})` : ""}`, names.get(r.lot_id), 0);
    out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    return { entries: out.slice(0, 80), members: mem.map((m: any) => ({ row: m.id, name: m.display_name })), more: out.length > 80 };
  });

/** Desfaz um lançamento FEITO PELA EQUIPE (nunca um do próprio dono). */
export const revokeTeamEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ kind: z.enum(["cost", "cattle_cost", "crop_sale", "cattle_sale", "cattle_loss"]), id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { data: gone, error } = await (context.supabase as any).from(TABLE[data.kind]).delete().eq("id", data.id).neq("created_by", context.userId).not("created_by", "is", null).select("id");
    if (error) throw dbError(error);
    if (!gone || gone.length === 0) throw new Error("Esse lançamento não existe mais.");
    return { ok: true };
  });
