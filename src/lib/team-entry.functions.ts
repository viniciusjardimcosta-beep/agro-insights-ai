import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dbError, isIsoDate } from "@/lib/db-utils";
import { can, type Permission } from "@/lib/team";

// Lançamentos feitos por um funcionário. Os dados ficam na conta do DONO (user_id = dono);
// "created_by" (preenchido pelo banco com o login de quem lança) identifica quem lançou.
// O banco confere tudo de novo (RLS): permissão, dono do talhão/lote e "lançado por".

const isoDate = z.string().refine(isIsoDate, "Data inválida (use AAAA-MM-DD)");
const NOT_ALLOWED = "Você não tem permissão para isso. Fale com o dono da conta.";
const NOTE = "Lançado pela equipe.";

type Ctx = { supabase: any; userId: string };

async function membership(context: Ctx, perm: Permission): Promise<string> {
  const { data } = await context.supabase
    .from("team_members").select("owner_id, permissions").eq("member_id", context.userId).maybeSingle();
  if (!data) throw new Error("Você não faz parte de nenhuma equipe.");
  if (!can(data.permissions as string[], perm)) throw new Error(NOT_ALLOWED);
  return data.owner_id as string;
}

const target = z.object({ kind: z.enum(["field", "lot", "farm"]), id: z.string().uuid() });

export const memberAddCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      target,
      category: z.string().min(1).max(60),
      description: z.string().trim().max(300).nullable().optional(),
      amount: z.number().gt(0).max(1e12),
      date: isoDate,
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const owner = await membership(context, "lancar_custos");
    const description = data.description || null;
    if (data.target.kind === "field") {
      const { error } = await context.supabase.from("costs").insert({
        user_id: owner, field_id: data.target.id, category: data.category, description,
        amount: data.amount, date: data.date, notes: NOTE,
      });
      if (error) throw dbError(error);
    } else {
      const { error } = await context.supabase.from("cattle_costs").insert({
        user_id: owner, category: data.category, description, amount: data.amount, date: data.date,
        ...(data.target.kind === "lot" ? { lot_id: data.target.id } : { lot_id: null, property_id: data.target.id }),
      });
      if (error) throw dbError(error);
    }
    return { ok: true };
  });

export const memberAddCropSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      field_id: z.string().uuid(),
      date: isoDate,
      bags: z.number().gt(0).max(1e9),
      price_per_bag: z.number().min(0).max(1e6),
      buyer: z.string().trim().max(120).nullable().optional(),
      notes: z.string().trim().max(500).nullable().optional(),
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const owner = await membership(context, "lancar_vendas");
    const { error } = await context.supabase.from("crop_sales").insert({
      user_id: owner, field_id: data.field_id, date: data.date, bags: data.bags,
      price_per_bag: data.price_per_bag, amount: Math.round(data.bags * data.price_per_bag * 100) / 100,
      buyer: data.buyer || null, notes: data.notes || null,
    });
    if (error) throw dbError(error);
    return { ok: true };
  });

export type MemberEntry = {
  kind: "cost" | "cattle_cost" | "crop_sale";
  id: string;
  date: string;
  title: string;
  amount: number;
  target_id: string | null;
  created_by: string | null;
  created_at: string;
};

/** O banco já limita: sem "ver todos os lançamentos" a pessoa só recebe o que ela mesma lançou. */
export const memberListEntries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ entries: MemberEntry[]; userId: string }> => {
    const { data: m } = await context.supabase.from("team_members").select("owner_id").eq("member_id", context.userId).maybeSingle();
    if (!m) throw new Error("Você não faz parte de nenhuma equipe.");
    const [c, cc, cs] = await Promise.all([
      context.supabase.from("costs").select("id, date, category, description, amount, field_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
      context.supabase.from("cattle_costs").select("id, date, category, description, amount, lot_id, property_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
      context.supabase.from("crop_sales").select("id, date, bags, buyer, amount, field_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
    ]);
    for (const r of [c, cc, cs]) if (r.error) throw dbError(r.error);
    const entries: MemberEntry[] = [
      ...(c.data ?? []).map((r: any) => ({ kind: "cost" as const, id: r.id, date: r.date, title: r.description || r.category, amount: Number(r.amount), target_id: r.field_id, created_by: r.created_by, created_at: r.created_at })),
      ...(cc.data ?? []).map((r: any) => ({ kind: "cattle_cost" as const, id: r.id, date: r.date, title: r.description || r.category, amount: Number(r.amount), target_id: r.lot_id ?? r.property_id, created_by: r.created_by, created_at: r.created_at })),
      ...(cs.data ?? []).map((r: any) => ({ kind: "crop_sale" as const, id: r.id, date: r.date, title: `Venda de ${Number(r.bags)} sacas${r.buyer ? ` — ${r.buyer}` : ""}`, amount: Number(r.amount), target_id: r.field_id, created_by: r.created_by, created_at: r.created_at })),
    ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 80);
    return { entries, userId: context.userId };
  });

const TABLE = { cost: "costs", cattle_cost: "cattle_costs", crop_sale: "crop_sales" } as const;

export const memberDeleteEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ kind: z.enum(["cost", "cattle_cost", "crop_sale"]), id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { data: gone, error } = await context.supabase.from(TABLE[data.kind]).delete().eq("id", data.id).select("id");
    if (error) throw dbError(error);
    if (!gone || gone.length === 0) throw new Error("Só dá para apagar o que você lançou nos últimos 7 dias.");
    return { ok: true };
  });
