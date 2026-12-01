import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dbError, isIsoDate } from "@/lib/db-utils";

// Venda de safra do dono. É um registro à parte: NÃO altera a receita calculada (produtividade × preço).
const isoDate = z.string().refine(isIsoDate, "Data inválida (use AAAA-MM-DD)");
const MISSING = "A venda de safra ainda não está disponível nesta conta. Avise o suporte.";

function isMissing(e: { code?: string; message?: string } | null | undefined) {
  return !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
}

export type CropSale = {
  id: string; field_id: string; date: string; bags: number; price_per_bag: number; amount: number;
  buyer: string | null; created_by: string | null; fields?: { name: string; crop: string } | null;
};

export const listCropSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CropSale[]> => {
    const { data, error } = await context.supabase
      .from("crop_sales").select("id, field_id, date, bags, price_per_bag, amount, buyer, created_by, fields(name, crop)")
      .order("date", { ascending: false }).order("created_at", { ascending: false });
    if (error) { if (isMissing(error)) return []; throw dbError(error); }
    return ((data ?? []) as any[]).map((r) => ({ ...r, bags: Number(r.bags), price_per_bag: Number(r.price_per_bag), amount: Number(r.amount) }));
  });

export const addCropSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      field_id: z.string().uuid(), date: isoDate, bags: z.number().gt(0).max(1e9), price_per_bag: z.number().min(0).max(1e6),
      buyer: z.string().trim().max(120).nullable().optional(),
    }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { data: field } = await context.supabase.from("fields").select("id").eq("id", data.field_id).maybeSingle();
    if (!field) throw new Error("Recurso não encontrado");
    const { error } = await context.supabase.from("crop_sales").insert({
      user_id: context.userId, field_id: data.field_id, date: data.date, bags: data.bags, price_per_bag: data.price_per_bag,
      amount: Math.round(data.bags * data.price_per_bag * 100) / 100, buyer: data.buyer || null,
    });
    if (error) { if (isMissing(error)) throw new Error(MISSING); throw dbError(error); }
    return { ok: true };
  });

export const deleteCropSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("crop_sales").delete().eq("id", data.id);
    if (error) throw dbError(error);
    return { ok: true };
  });
