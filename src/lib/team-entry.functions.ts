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

const NOT_ALLOWED_MSG = NOT_ALLOWED;

/** Vários custos de uma vez (foto do caderno), já conferidos pela pessoa. */
export const memberAddCosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      rows: z.array(z.object({
        target,
        category: z.string().min(1).max(60),
        description: z.string().trim().max(300).nullable().optional(),
        amount: z.number().gt(0).max(1e12),
        date: isoDate,
      })).min(1).max(100),
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const owner = await membership(context, "lancar_custos");
    const fieldRows = data.rows.filter((r) => r.target.kind === "field").map((r) => ({
      user_id: owner, field_id: r.target.id, category: r.category, description: r.description || null,
      amount: r.amount, date: r.date, notes: "Lido de foto do caderno (equipe).",
    }));
    const cattleRows = data.rows.filter((r) => r.target.kind !== "field").map((r) => ({
      user_id: owner, category: r.category, description: r.description || null, amount: r.amount, date: r.date, notes: "Lido de foto do caderno (equipe).",
      ...(r.target.kind === "lot" ? { lot_id: r.target.id } : { lot_id: null, property_id: r.target.id }),
    }));
    if (fieldRows.length > 0) {
      const { error } = await context.supabase.from("costs").insert(fieldRows);
      if (error) throw dbError(error);
    }
    if (cattleRows.length > 0) {
      const { error } = await context.supabase.from("cattle_costs").insert(cattleRows);
      if (error) throw dbError(error);
    }
    return { count: data.rows.length };
  });

const RPC_ERRORS: Record<string, string> = {
  not_allowed: NOT_ALLOWED_MSG,
  no_heads: "Não há tantas cabeças restantes neste lote.",
  invalid_value: "Confira os valores informados.",
};
function rpcError(message: string | undefined): Error {
  for (const [k, v] of Object.entries(RPC_ERRORS)) if ((message ?? "").includes(k)) return new Error(v);
  return new Error("Não foi possível lançar agora. Tente de novo em instantes.");
}

export const memberImportCosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      rows: z.array(z.object({
        target,
        category: z.string().min(1).max(60),
        description: z.string().trim().max(300).nullable().optional(),
        amount: z.number().gt(0).max(1e12),
        date: isoDate,
      })).min(1).max(100),
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const owner = await membership(context, "importar_planilha");
    const fieldRows = data.rows.filter((r) => r.target.kind === "field").map((r) => ({
      user_id: owner, field_id: r.target.id, category: r.category, description: r.description || null,
      amount: r.amount, date: r.date, notes: "Importado de planilha (equipe).",
    }));
    const cattleRows = data.rows.filter((r) => r.target.kind !== "field").map((r) => ({
      user_id: owner, category: r.category, description: r.description || null, amount: r.amount, date: r.date, notes: "Importado de planilha (equipe).",
      ...(r.target.kind === "lot" ? { lot_id: r.target.id } : { lot_id: null, property_id: r.target.id }),
    }));
    if (fieldRows.length > 0) {
      const { error } = await context.supabase.from("costs").insert(fieldRows);
      if (error) throw dbError(error);
    }
    if (cattleRows.length > 0) {
      const { error } = await context.supabase.from("cattle_costs").insert(cattleRows);
      if (error) throw dbError(error);
    }
    return { count: data.rows.length };
  });

export const memberAddCattleSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      lot_id: z.string().uuid(), date: isoDate, head_count: z.number().int().min(1).max(100000),
      arrobas: z.number().gt(0).max(1e7).nullable().optional(), amount: z.number().gt(0).max(1e12),
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("team_add_cattle_sale", {
      ...({ _lot: data.lot_id, _date: data.date, _head: data.head_count, _arrobas: data.arrobas ?? null, _amount: data.amount,
    } as any) });
    if (error) throw rpcError(error.message);
    return { ok: true };
  });

export const memberAddCattleLoss = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      lot_id: z.string().uuid(), date: isoDate, head_count: z.number().int().min(1).max(100000),
      cause: z.enum(["morte", "roubo", "sumico", "outro"]).nullable().optional(),
      notes: z.string().trim().max(300).nullable().optional(),
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("team_add_cattle_loss", {
      ...({ _lot: data.lot_id, _date: data.date, _head: data.head_count, _cause: data.cause ?? null, _notes: data.notes ?? null,
    } as any) });
    if (error) throw rpcError(error.message);
    return { ok: true };
  });

export type MemberEntry = {
  kind: "cost" | "cattle_cost" | "crop_sale" | "cattle_sale" | "cattle_loss";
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
    const [c, cc, cs, gs, gl] = await Promise.all([
      context.supabase.from("costs").select("id, date, category, description, amount, field_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
      context.supabase.from("cattle_costs").select("id, date, category, description, amount, lot_id, property_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
      context.supabase.from("crop_sales").select("id, date, bags, buyer, amount, field_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
      context.supabase.from("cattle_sales").select("id, date, head_count, amount, lot_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
      context.supabase.from("cattle_losses").select("id, date, head_count, cause, lot_id, created_by, created_at").order("created_at", { ascending: false }).limit(60),
    ]);
    for (const r of [c, cc, cs, gs, gl]) if (r.error) throw dbError(r.error);
    const entries: MemberEntry[] = [
      ...(c.data ?? []).map((r: any) => ({ kind: "cost" as const, id: r.id, date: r.date, title: r.description || r.category, amount: Number(r.amount), target_id: r.field_id, created_by: r.created_by, created_at: r.created_at })),
      ...(cc.data ?? []).map((r: any) => ({ kind: "cattle_cost" as const, id: r.id, date: r.date, title: r.description || r.category, amount: Number(r.amount), target_id: r.lot_id ?? r.property_id, created_by: r.created_by, created_at: r.created_at })),
      ...(gs.data ?? []).map((r: any) => ({ kind: "cattle_sale" as const, id: r.id, date: r.date, title: `Venda de ${r.head_count} cab.`, amount: Number(r.amount), target_id: r.lot_id, created_by: r.created_by, created_at: r.created_at })),
      ...(gl.data ?? []).map((r: any) => ({ kind: "cattle_loss" as const, id: r.id, date: r.date, title: `Baixa de ${r.head_count} cab.${r.cause ? ` (${r.cause})` : ""}`, amount: 0, target_id: r.lot_id, created_by: r.created_by, created_at: r.created_at })),
      ...(cs.data ?? []).map((r: any) => ({ kind: "crop_sale" as const, id: r.id, date: r.date, title: `Venda de ${Number(r.bags)} sacas${r.buyer ? ` — ${r.buyer}` : ""}`, amount: Number(r.amount), target_id: r.field_id, created_by: r.created_by, created_at: r.created_at })),
    ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 80);
    return { entries, userId: context.userId };
  });

const TABLE = { cost: "costs", cattle_cost: "cattle_costs", crop_sale: "crop_sales", cattle_sale: "cattle_sales", cattle_loss: "cattle_losses" } as const;

export const memberDeleteEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ kind: z.enum(["cost", "cattle_cost", "crop_sale", "cattle_sale", "cattle_loss"]), id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { data: gone, error } = await context.supabase.from(TABLE[data.kind]).delete().eq("id", data.id).select("id");
    if (error) throw dbError(error);
    if (!gone || gone.length === 0) throw new Error("Só dá para apagar o que você lançou nos últimos 7 dias.");
    return { ok: true };
  });
