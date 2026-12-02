import { IMPORT_NOTE_MARK } from "@/lib/cost-import";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dbError, isIsoDate } from "@/lib/db-utils";
import { CATTLE_PHASES, LOSS_CAUSES } from "@/lib/cattle";

const isoDate = z.string().refine(isIsoDate, "Data inválida (use AAAA-MM-DD)");
const NOT_FOUND = "Recurso não encontrado";
const NOT_READY = "A pecuária ainda não está disponível nesta conta.";

/** O banco ainda não tem as tabelas/colunas da pecuária (migração não aplicada). */
function isMissing(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "42703" || error.code === "PGRST205" || error.code === "PGRST204" ||
    /does not exist|schema cache/i.test(error.message ?? "");
}

// ---------------- Atividades do perfil ----------------
/** Quais atividades a pessoa usa. Qualquer falha vira "só lavoura": a pecuária nunca aparece por engano. */
export const getActivities = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("profiles").select("activities").eq("id", context.userId).maybeSingle();
    if (error || !data) return { lavoura: true, pecuaria: false };
    const list = (data as { activities?: string[] | null }).activities ?? [];
    // Lista vazia (conta antiga) conta como lavoura, como sempre foi.
    return { lavoura: list.length === 0 || list.includes("lavoura"), pecuaria: list.includes("pecuaria") };
  });

/** Liga e desliga cada atividade (lavoura e pecuária têm o mesmo peso). Pelo menos uma precisa ficar ligada. */
export const setActivities = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ lavoura: z.boolean(), pecuaria: z.boolean() }).refine((v) => v.lavoura || v.pecuaria, "Deixe pelo menos uma atividade ligada.").parse(input),
  )
  .handler(async ({ context, data }) => {
    const activities = [...(data.lavoura ? ["lavoura"] : []), ...(data.pecuaria ? ["pecuaria"] : [])];
    const { error } = await context.supabase.from("profiles").update({ activities }).eq("id", context.userId);
    if (error) {
      if (isMissing(error)) throw new Error(NOT_READY);
      throw dbError(error);
    }
    return { ok: true };
  });

export const setPecuariaEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ enabled: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const activities = data.enabled ? ["lavoura", "pecuaria"] : ["lavoura"];
    const { error } = await context.supabase.from("profiles").update({ activities }).eq("id", context.userId);
    if (error) {
      if (isMissing(error)) throw new Error(NOT_READY);
      throw dbError(error);
    }
    return { ok: true };
  });

// ---------------- Leitura ----------------
export const listCattle = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [lots, costs, sales, losses, weighings] = await Promise.all([
      context.supabase.from("cattle_lots").select("*").order("entry_date", { ascending: false }).limit(500),
      context.supabase.from("cattle_costs").select("*").order("date", { ascending: false }).limit(5000),
      context.supabase.from("cattle_sales").select("*").order("date", { ascending: false }).limit(2000),
      context.supabase.from("cattle_losses").select("*").order("date", { ascending: false }).limit(2000),
      context.supabase.from("cattle_weighings").select("*").order("date", { ascending: false }).limit(5000),
    ]);
    const err = lots.error ?? costs.error ?? sales.error;
    if (err) {
      if (isMissing(err)) return { ready: false as const, lossesReady: false, weighingsReady: false, lots: [], costs: [], sales: [], losses: [], weighings: [] };
      throw dbError(err);
    }
    // Baixas são uma tabela mais nova: se ainda não existe, o resto da pecuária segue funcionando.
    if (losses.error && !isMissing(losses.error)) throw dbError(losses.error);
    const lossesReady = !losses.error;
    // Pesagens também são uma tabela nova: sem ela, o resto da pecuária segue funcionando.
    if (weighings.error && !isMissing(weighings.error)) throw dbError(weighings.error);
    const weighingsReady = !weighings.error;
    return { ready: true as const, lossesReady, weighingsReady, weighings: weighingsReady ? weighings.data ?? [] : [], lots: lots.data ?? [], costs: costs.data ?? [], sales: sales.data ?? [], losses: lossesReady ? losses.data ?? [] : [] };
  });

async function ownsLot(context: { supabase: any }, lotId: string): Promise<{ head_count: number; status: string }> {
  const { data } = await context.supabase.from("cattle_lots").select("head_count, status").eq("id", lotId).maybeSingle();
  if (!data) throw new Error(NOT_FOUND);
  return data as { head_count: number; status: string };
}

/** Cabeças já baixadas no lote (0 se a tabela de baixas ainda não existe). */
async function lostHeads(context: { supabase: any }, lotId: string): Promise<number> {
  const { data, error } = await context.supabase.from("cattle_losses").select("head_count").eq("lot_id", lotId);
  if (error) return 0;
  return ((data ?? []) as { head_count: number }[]).reduce((a, l) => a + l.head_count, 0);
}

// ---------------- Lotes ----------------
const lotInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  phase: z.enum(CATTLE_PHASES),
  head_count: z.number().int().min(1).max(100000),
  entry_date: isoDate,
  entry_avg_weight_kg: z.number().gt(0).max(2000).nullable().optional(),
  purchase_amount: z.number().min(0).max(1e12),
  notes: z.string().max(500).nullable().optional(),
  // Detalhes opcionais (modo detalhado): o modo simples não envia nada disso.
  sex: z.enum(["macho", "femea"]).nullable().optional(),
  entry_age_months: z.number().int().min(0).max(360).nullable().optional(),
  // Fazenda do lote (só quando a pessoa tem mais de uma). Sem informar, o lote fica "sem fazenda".
  property_id: z.string().uuid().nullable().optional(),
  // ILP: talhão em que o lote pasta (opcional). null tira o vínculo.
  field_id: z.string().uuid().nullable().optional(),
});

export const saveLot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => lotInput.parse(input))
  .handler(async ({ context, data }) => {
    if (data.id) {
      await ownsLot(context, data.id);
      const { data: sold } = await context.supabase.from("cattle_sales").select("head_count").eq("lot_id", data.id);
      const headsSold = ((sold ?? []) as { head_count: number }[]).reduce((a, s) => a + s.head_count, 0);
      const headsLost = await lostHeads(context, data.id);
      if (data.head_count < headsSold + headsLost) throw new Error(`Este lote já teve ${headsSold} vendidas e ${headsLost} baixas. A quantidade não pode ser menor que ${headsSold + headsLost}.`);
    }
    if (data.field_id) {
      const { data: f } = await context.supabase.from("fields").select("id, property_id").eq("id", data.field_id).maybeSingle();
      if (!f) throw new Error("Talhão não encontrado.");
      const fp = (f as { property_id?: string | null }).property_id ?? null;
      if (data.property_id && fp && fp !== data.property_id) throw new Error("O talhão do pasto precisa ser da mesma fazenda do lote.");
    }
    const row = { ...data, user_id: context.userId, entry_avg_weight_kg: data.entry_avg_weight_kg ?? null, notes: data.notes ?? null };
    const { error } = await context.supabase.from("cattle_lots").upsert(row);
    if (error) {
      if (data.field_id !== undefined && isMissing(error)) throw new Error("Ligar o lote a um talhão ainda não está disponível nesta conta. Avise o suporte.");
      if (data.property_id !== undefined && isMissing(error)) throw new Error("Escolher a fazenda do lote ainda não está disponível nesta conta. Avise o suporte.");
      const detail = data.sex !== undefined || data.entry_age_months !== undefined || data.phase === "cria" || data.phase === "reprodutor";
      if (detail && (isMissing(error) || error.code === "23514")) throw new Error("Os detalhes do rebanho (sexo, idade, matrizes e reprodutores) ainda não estão disponíveis nesta conta.");
      throw dbError(error);
    }
    await resync(context);
    return { ok: true };
  });

export const deleteLot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await ownsLot(context, data.id);
    // Os arquivos das fotos não somem com a linha do lote: apagar antes.
    const { removeLotPhotos } = await import("@/lib/lot-photos.server");
    await removeLotPhotos(context.supabase, { lotId: data.id }).catch(() => {});
    const { error } = await context.supabase.from("cattle_lots").delete().eq("id", data.id);
    if (error) throw dbError(error);
    await resync(context);
    return { ok: true };
  });

// ---------------- Custos ----------------
const costInput = z.object({
  lot_id: z.string().uuid().nullable(), // null = custo geral da fazenda
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).nullable().optional(),
  amount: z.number().gt(0).max(1e12),
  date: isoDate,
  // Só vale para custo geral (sem lote): de qual fazenda ele é. Sem informar, fica "sem fazenda".
  property_id: z.string().uuid().nullable().optional(),
});

/** Custo de lote não leva fazenda (ela vem do lote); custo geral leva a fazenda só se for da pessoa. */
async function farmOfCost(context: { supabase: any }, lotId: string | null, propertyId: string | null | undefined): Promise<string | null | undefined> {
  if (lotId !== null || !propertyId) return lotId === null ? propertyId ?? undefined : undefined;
  const { data } = await context.supabase.from("properties").select("id").eq("id", propertyId).maybeSingle();
  if (!data) throw new Error(NOT_FOUND);
  return propertyId;
}
const FARM_COST_MISSING = "Escolher a fazenda do custo geral ainda não está disponível nesta conta. Avise o suporte.";

export const addCattleCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => costInput.parse(input))
  .handler(async ({ context, data }) => {
    if (data.lot_id) await ownsLot(context, data.lot_id);
    const property_id = await farmOfCost(context, data.lot_id, data.property_id);
    const { property_id: _drop, ...rest } = data;
    const { error } = await context.supabase.from("cattle_costs").insert({ ...rest, ...(property_id ? { property_id } : {}), description: data.description || null, user_id: context.userId });
    if (error) {
      if (property_id && isMissing(error)) throw new Error(FARM_COST_MISSING);
      throw dbError(error);
    }
    return { ok: true };
  });

const costRow = costInput.extend({ description: z.string().trim().max(300).nullable().optional() });

/** Vários custos de uma vez (foto do caderno): uma conferência de donos, um insert. */
export const addCattleCosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ rows: z.array(costRow).min(1).max(100), source: z.enum(["foto", "planilha"]).optional() }).parse(input))
  .handler(async ({ context, data }) => {
    const lotIds = [...new Set(data.rows.map((r) => r.lot_id).filter((x): x is string => x !== null))];
    if (lotIds.length > 0) {
      const { data: mine } = await context.supabase.from("cattle_lots").select("id").in("id", lotIds);
      if (((mine ?? []) as { id: string }[]).length !== lotIds.length) throw new Error(NOT_FOUND);
    }
    const farmIds = [...new Set(data.rows.filter((r) => r.lot_id === null && r.property_id).map((r) => r.property_id as string))];
    for (const id of farmIds) await farmOfCost(context, null, id);
    const rows = data.rows.map(({ property_id, ...r }) => ({ ...r, ...(r.lot_id === null && property_id ? { property_id } : {}), description: r.description || null, notes: data.source === "planilha" ? IMPORT_NOTE_MARK : "Lido de foto do caderno.", user_id: context.userId }));
    const { error } = await context.supabase.from("cattle_costs").insert(rows);
    if (error) {
      if (farmIds.length > 0 && isMissing(error)) throw new Error(FARM_COST_MISSING);
      throw dbError(error);
    }
    return { lines: rows.length };
  });

export const deleteCattleCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("cattle_costs").delete().eq("id", data.id);
    if (error) throw dbError(error);
    return { ok: true };
  });

/** Liga à fazenda escolhida todos os lotes que estão "sem fazenda". */
export const assignLotsToFarm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ property_id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: farm } = await context.supabase.from("properties").select("id").eq("id", data.property_id).maybeSingle();
    if (!farm) throw new Error("Fazenda não encontrada.");
    const { data: rows, error } = await context.supabase.from("cattle_lots").update({ property_id: data.property_id }).is("property_id", null).select("id");
    if (error) {
      if (isMissing(error)) throw new Error("Escolher a fazenda do lote ainda não está disponível nesta conta. Avise o suporte.");
      throw dbError(error);
    }
    return { count: rows?.length ?? 0 };
  });

// ---------------- Vendas ----------------
const saleInput = z.object({
  lot_id: z.string().uuid(),
  date: isoDate,
  head_count: z.number().int().min(1).max(100000),
  arrobas: z.number().gt(0).max(1e7).nullable().optional(),
  amount: z.number().gt(0).max(1e12),
});

async function refreshLotStatus(context: { supabase: any }, lotId: string, headCount: number) {
  const { data } = await context.supabase.from("cattle_sales").select("head_count").eq("lot_id", lotId);
  const sold = ((data ?? []) as { head_count: number }[]).reduce((a, s) => a + s.head_count, 0);
  const lost = await lostHeads(context, lotId);
  await context.supabase.from("cattle_lots").update({ status: sold + lost >= headCount ? "vendido" : "ativo" }).eq("id", lotId);
}

export const addCattleSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saleInput.parse(input))
  .handler(async ({ context, data }) => {
    const lot = await ownsLot(context, data.lot_id);
    const { data: prev } = await context.supabase.from("cattle_sales").select("head_count").eq("lot_id", data.lot_id);
    const already = ((prev ?? []) as { head_count: number }[]).reduce((a, s) => a + s.head_count, 0);
    const lost = await lostHeads(context, data.lot_id);
    if (already + lost + data.head_count > lot.head_count) {
      throw new Error(`Só restam ${Math.max(0, lot.head_count - already - lost)} cabeças neste lote.`);
    }
    const { error } = await context.supabase.from("cattle_sales").insert({ ...data, arrobas: data.arrobas ?? null, user_id: context.userId });
    if (error) throw dbError(error);
    await refreshLotStatus(context, data.lot_id, lot.head_count);
    // Lote vendido por inteiro: as fotos da compra não são mais necessárias.
    if (already + lost + data.head_count >= lot.head_count) {
      const { removeLotPhotos } = await import("@/lib/lot-photos.server");
      await removeLotPhotos(context.supabase, { lotId: data.lot_id }).catch(() => {});
    }
    await resync(context);
    return { ok: true };
  });

export const deleteCattleSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: sale } = await context.supabase.from("cattle_sales").select("lot_id").eq("id", data.id).maybeSingle();
    if (!sale) throw new Error(NOT_FOUND);
    const { error } = await context.supabase.from("cattle_sales").delete().eq("id", data.id);
    if (error) throw dbError(error);
    const lot = await ownsLot(context, (sale as { lot_id: string }).lot_id);
    await refreshLotStatus(context, (sale as { lot_id: string }).lot_id, lot.head_count);
    await resync(context);
    return { ok: true };
  });

// ---------------- Baixas ----------------
const lossInput = z.object({
  lot_id: z.string().uuid(),
  date: isoDate,
  head_count: z.number().int().min(1).max(100000),
  notes: z.string().trim().max(300).nullable().optional(),
  cause: z.enum(LOSS_CAUSES).nullable().optional(),
});

export const addCattleLoss = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => lossInput.parse(input))
  .handler(async ({ context, data }) => {
    const lot = await ownsLot(context, data.lot_id);
    const { data: prev } = await context.supabase.from("cattle_sales").select("head_count").eq("lot_id", data.lot_id);
    const sold = ((prev ?? []) as { head_count: number }[]).reduce((a, s) => a + s.head_count, 0);
    const lost = await lostHeads(context, data.lot_id);
    const left = Math.max(0, lot.head_count - sold - lost);
    if (data.head_count > left) throw new Error(`Só restam ${left} cabeças neste lote.`);
    const { error } = await context.supabase.from("cattle_losses").insert({ ...data, cause: data.cause || undefined, notes: data.notes || null, user_id: context.userId });
    if (error) {
      if (isMissing(error)) throw new Error("O registro de baixas ainda não está disponível nesta conta.");
      throw dbError(error);
    }
    await refreshLotStatus(context, data.lot_id, lot.head_count);
    await resync(context);
    return { ok: true };
  });

export const deleteCattleLoss = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row } = await context.supabase.from("cattle_losses").select("lot_id").eq("id", data.id).maybeSingle();
    if (!row) throw new Error(NOT_FOUND);
    const lotId = (row as { lot_id: string }).lot_id;
    const lot = await ownsLot(context, lotId);
    const { error } = await context.supabase.from("cattle_losses").delete().eq("id", data.id);
    if (error) throw dbError(error);
    await refreshLotStatus(context, lotId, lot.head_count);
    await resync(context);
    return { ok: true };
  });

// ---------------- Nascimentos ----------------
const birthInput = z.object({
  dam_lot_id: z.string().uuid(),
  date: isoDate,
  sex: z.enum(["macho", "femea"]),
  head_count: z.number().int().min(1).max(1000),
  sire_name: z.string().trim().max(80).nullable().optional(),
});

/** Registra nascimento: cria um lote de bezerros (idade 0) ligado ao lote de matrizes e ao touro pai. */
export const addCattleBirth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => birthInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: dam } = await context.supabase.from("cattle_lots").select("id, phase").eq("id", data.dam_lot_id).maybeSingle();
    if (!dam) throw new Error(NOT_FOUND);
    const [y, m, d] = data.date.split("-");
    const row = {
      user_id: context.userId,
      name: `${data.sex === "femea" ? "Bezerras" : "Bezerros"} nascidos ${d}/${m}/${y}`,
      phase: "recria",
      head_count: data.head_count,
      entry_date: data.date,
      entry_avg_weight_kg: null,
      purchase_amount: 0,
      notes: null,
      sex: data.sex,
      entry_age_months: 0,
      born_here: true,
      sire_name: data.sire_name || null,
      dam_lot_id: data.dam_lot_id,
    };
    const { error } = await context.supabase.from("cattle_lots").insert(row);
    if (error) {
      if (isMissing(error)) throw new Error("O registro de nascimentos ainda não está disponível nesta conta.");
      throw dbError(error);
    }
    return { ok: true };
  });


// ---------------- Pesagens (GMD) ----------------
const weighInput = z.object({
  lot_id: z.string().uuid(),
  date: isoDate,
  avg_weight_kg: z.number().gt(0).max(2000),
  notes: z.string().trim().max(300).nullable().optional(),
});

async function resync(context: { supabase: any; userId: string }) {
  const { resyncAlerts } = await import("@/lib/alerts.server");
  await resyncAlerts(context.supabase, context.userId);
}

export const addCattleWeighing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => weighInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: lot } = await context.supabase.from("cattle_lots").select("entry_date").eq("id", data.lot_id).maybeSingle();
    if (!lot) throw new Error(NOT_FOUND);
    if (data.date < (lot as { entry_date: string }).entry_date) throw new Error("A pesagem não pode ser antes da entrada do lote.");
    if (data.date > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) throw new Error("A data da pesagem não pode ser no futuro.");
    const { error } = await context.supabase.from("cattle_weighings").insert({ ...data, notes: data.notes || null, user_id: context.userId });
    if (error) {
      if (isMissing(error)) throw new Error("O registro de pesagens ainda não está disponível nesta conta. Avise o suporte.");
      throw dbError(error);
    }
    await resync(context);
    return { ok: true };
  });

export const deleteCattleWeighing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: gone, error } = await context.supabase.from("cattle_weighings").delete().eq("id", data.id).select("id");
    if (error) throw dbError(error);
    if (!gone || gone.length === 0) throw new Error(NOT_FOUND);
    await resync(context);
    return { ok: true };
  });
