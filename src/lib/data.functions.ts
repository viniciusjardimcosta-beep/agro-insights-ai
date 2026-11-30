import { todayBR } from "@/lib/format-pt";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { recordAuditEvent, type AuditEventType } from "@/lib/audit.server";
import { dbError, fetchAll, isIsoDate } from "@/lib/db-utils";
import { splitByArea } from "@/lib/cost-split";
import { IMPORT_NOTE_MARK } from "@/lib/cost-import";

const isoDate = z.string().refine(isIsoDate, "Data inválida (use AAAA-MM-DD)");

const NOT_FOUND = "Recurso não encontrado";

// Auditoria: apenas ação + entidade. Nenhum valor financeiro, descrição ou nome.
type Ctx = { supabase: any; userId: string };
async function audit(
  context: Ctx,
  eventType: AuditEventType,
  opts: { entityType: string; entityId?: string | null; propertyId?: string | null; durationMs?: number },
) {
  await recordAuditEvent(context.supabase, {
    eventType,
    entityType: opts.entityType,
    entityId: opts.entityId ?? null,
    propertyId: opts.propertyId ?? null,
    metadata: opts.durationMs !== undefined ? { duration_ms: opts.durationMs } : {},
  });
}

// ---------------- Properties ----------------
export const listProperties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("properties")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw dbError(error);
    return data ?? [];
  });

const propertyInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(120),
  city: z.string().max(120).optional().nullable(),
  state: z.string().max(2).optional().nullable(),
  total_area: z.number().min(0),
  activity: z.enum(["plantio", "pecuaria", "ilp"]).nullable().optional(),
});

export const upsertProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => propertyInput.parse(input))
  .handler(async ({ context, data }) => {
    // activity só é enviada quando informada: sem a coluna nova no banco, o resto segue funcionando.
    const { activity, ...rest } = data;
    const row = { ...rest, ...(activity ? { activity } : {}), user_id: context.userId };
    if (data.id) {
      const { data: existing } = await context.supabase
        .from("properties").select("id").eq("id", data.id).maybeSingle();
      if (!existing) throw new Error(NOT_FOUND);
    }
    // Segunda fazenda da conta: lotes e custos gerais que ficaram "sem fazenda" eram da primeira. Ligamos a ela
    // (só se a primeira cria gado), senão o produtor "perde" os lotes ao escolher a primeira no seletor.
    let adoptInto: string | null = null;
    if (!data.id) {
      const { data: prev } = await context.supabase.from("properties").select("id, activity").order("created_at").limit(2);
      if (prev && prev.length === 1 && prev[0].activity !== "plantio") adoptInto = prev[0].id as string;
    }
    const { error } = await context.supabase.from("properties").upsert(row);
    if (!error && adoptInto) {
      try {
        await context.supabase.from("cattle_lots").update({ property_id: adoptInto }).is("property_id", null);
        await context.supabase.from("cattle_costs").update({ property_id: adoptInto }).is("lot_id", null).is("property_id", null);
      } catch { /* tabelas/colunas novas ainda não existem: segue sem ligar */ }
    }
    if (error) {
      if (activity && ["42703", "PGRST204"].includes((error as { code?: string }).code ?? ""))
        throw new Error("A escolha de atividade por fazenda ainda não está disponível. Avise o suporte.");
      throw dbError(error);
    }
    await audit(context, data.id ? "property_updated" : "property_created", {
      entityType: "property",
      entityId: data.id ?? null,
      propertyId: data.id ?? null,
    });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

export const deleteProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("properties").delete().eq("id", data.id);
    if (error) throw dbError(error);
    await audit(context, "property_deleted", { entityType: "property", entityId: data.id });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

// ---------------- Fields ----------------
export const listFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("fields")
      .select("*, properties(name)")
      .order("created_at", { ascending: false });
    if (error) throw dbError(error);
    return data ?? [];
  });

const fieldInput = z.object({
  id: z.string().uuid().optional(),
  property_id: z.string().uuid(),
  name: z.string().min(1).max(120),
  area: z.number().min(0),
  crop: z.string().min(1).max(40),
  season: z.string().max(40).optional().nullable(),
  planting_date: isoDate.optional().nullable(),
  estimated_yield: z.number().min(0).optional().nullable(),
  real_yield: z.number().min(0).optional().nullable(),
});

export const upsertField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => fieldInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: prop } = await context.supabase
      .from("properties").select("id").eq("id", data.property_id).maybeSingle();
    if (!prop) throw new Error(NOT_FOUND);
    if (data.id) {
      const { data: existing } = await context.supabase
        .from("fields").select("id").eq("id", data.id).maybeSingle();
      if (!existing) throw new Error(NOT_FOUND);
    }
    const row = { ...data, user_id: context.userId };
    const { error } = await context.supabase.from("fields").upsert(row);
    if (error) throw dbError(error);
    await audit(context, data.id ? "field_updated" : "field_created", {
      entityType: "field",
      entityId: data.id ?? null,
      propertyId: data.property_id,
    });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

export const deleteField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("fields").delete().eq("id", data.id);
    if (error) throw dbError(error);
    await audit(context, "field_deleted", { entityType: "field", entityId: data.id });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

// ---------------- Costs ----------------
export const listCosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("costs")
      .select("*, fields(name, crop)")
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }); // mesmo dia: o lançamento mais novo primeiro
    if (error) throw dbError(error);
    return data ?? [];
  });

const costInput = z.object({
  id: z.string().uuid().optional(),
  field_id: z.string().uuid(),
  category: z.string().min(1).max(60),
  description: z.string().max(300).optional().nullable(),
  amount: z.number().min(0),
  date: isoDate,
  notes: z.string().max(500).optional().nullable(),
});

export const upsertCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => costInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: field } = await context.supabase
      .from("fields").select("id").eq("id", data.field_id).maybeSingle();
    if (!field) throw new Error(NOT_FOUND);
    if (data.id) {
      const { data: existing } = await context.supabase
        .from("costs").select("id").eq("id", data.id).maybeSingle();
      if (!existing) throw new Error(NOT_FOUND);
    }
    const row = { ...data, user_id: context.userId };
    const { error } = await context.supabase.from("costs").upsert(row);
    if (error) throw dbError(error);
    await audit(context, data.id ? "cost_updated" : "cost_created", {
      entityType: "cost",
      entityId: data.id ?? null,
      propertyId: null,
    });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

const costSplitInput = z.object({
  field_ids: z.array(z.string().uuid()).min(1).max(200),
  category: z.string().min(1).max(60),
  description: z.string().max(300).optional().nullable(),
  amount: z.number().gt(0).max(1e12),
  date: isoDate,
  notes: z.string().max(400).optional().nullable(),
});

// Lança um custo da fazenda dividido entre talhões, proporcional à área.
// A área vem do banco (nunca do navegador) e tudo entra numa única gravação.
export const createCostSplit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => costSplitInput.parse(input))
  .handler(async ({ context, data }) => {
    const ids = [...new Set(data.field_ids)];
    const { data: fields, error: fErr } = await context.supabase
      .from("fields").select("id, area").in("id", ids);
    if (fErr) throw dbError(fErr);
    if (!fields || fields.length !== ids.length) throw new Error(NOT_FOUND);

    const shares = splitByArea(
      data.amount,
      fields.map((f: { id: string; area: number | string }) => ({ id: f.id, area: Number(f.area) })),
    );
    if (shares.length === 0) {
      throw new Error("Os talhões escolhidos não têm área cadastrada. Informe a área para ratear.");
    }

    const total = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(data.amount);
    const note =
      `Rateio por área: ${total} entre ${shares.length} talhões.` + (data.notes ? ` ${data.notes}` : "");
    const rows = shares.map((s) => ({
      user_id: context.userId,
      field_id: s.field_id,
      category: data.category,
      description: data.description ?? null,
      amount: s.amount,
      date: data.date,
      notes: note,
    }));
    const { error } = await context.supabase.from("costs").insert(rows);
    if (error) throw dbError(error);
    await audit(context, "cost_created", { entityType: "cost", entityId: null, propertyId: null });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true, count: rows.length };
  });

const importRow = z.object({
  target: z.union([z.literal("all"), z.string().uuid()]),
  category: z.string().min(1).max(60),
  description: z.string().max(300).optional().nullable(),
  amount: z.number().gt(0).max(1e12),
  date: isoDate,
});

// Importa várias linhas de custo já revisadas pelo usuário (planilha/CSV).
// Cada linha vai para um talhão ou é dividida por área ("all"). Tudo numa única gravação.
export const importCosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ rows: z.array(importRow).min(1).max(1000), source: z.enum(["planilha", "foto"]).default("planilha") }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const tag = data.source === "foto" ? "Lido de foto do caderno." : "Importado de planilha.";
    const { data: fields, error: fErr } = await context.supabase.from("fields").select("id, area");
    if (fErr) throw dbError(fErr);
    const mine = new Map((fields ?? []).map((f: { id: string; area: number | string }) => [f.id, Number(f.area)]));
    const all = [...mine.entries()].map(([id, area]) => ({ id, area }));

    const out: {
      user_id: string; field_id: string; category: string; description: string | null;
      amount: number; date: string; notes: string | null;
    }[] = [];
    for (const r of data.rows) {
      if (r.target === "all") {
        const shares = splitByArea(r.amount, all);
        if (shares.length === 0) throw new Error("Cadastre a área dos talhões para ratear custos da fazenda.");
        const total = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(r.amount);
        for (const s of shares) {
          out.push({
            user_id: context.userId, field_id: s.field_id, category: r.category,
            description: r.description ?? null, amount: s.amount, date: r.date,
            notes: `Rateio por área: ${total} entre ${shares.length} talhões. ${tag}`,
          });
        }
      } else {
        if (!mine.has(r.target)) throw new Error(NOT_FOUND);
        out.push({
          user_id: context.userId, field_id: r.target, category: r.category,
          description: r.description ?? null, amount: r.amount, date: r.date,
          notes: tag,
        });
      }
    }
    if (out.length > 5000) throw new Error("Importação grande demais. Divida em partes menores.");
    const { error } = await context.supabase.from("costs").insert(out);
    if (error) throw dbError(error);
    await audit(context, "cost_created", { entityType: "cost", entityId: null, propertyId: null });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true, count: out.length, lines: data.rows.length };
  });

// Desfaz uma importação: apaga só custos marcados como importados (nunca lançamentos manuais).
export const undoImportedCosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(2000) }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: gone, error } = await context.supabase
      .from("costs").delete().in("id", data.ids).like("notes", `%${IMPORT_NOTE_MARK}%`).select("id");
    if (error) throw dbError(error);
    await audit(context, "cost_deleted", { entityType: "cost", entityId: null, propertyId: null });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true, count: gone?.length ?? 0 };
  });

const quickStartInput = z.object({
  name: z.string().trim().min(1).max(120),
  state: z.string().length(2),
  crop: z.string().min(1).max(40),
  area: z.number().gt(0).max(10_000_000),
  estimated_yield: z.number().min(0).max(100_000).optional().nullable(),
  price_per_bag: z.number().min(0).max(1_000_000).optional().nullable(),
  withCattle: z.boolean().optional(),
});

// Primeiros passos em uma tela só: cria a propriedade, o primeiro talhão e (se informado) o preço da cultura.
export const quickStartFarm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => quickStartInput.parse(input))
  .handler(async ({ context, data }) => {
    // Se a pessoa já tem propriedade (mas nenhum talhão), usa a primeira em vez de criar outra igual.
    const { data: existing } = await context.supabase.from("properties").select("id").order("created_at").limit(1);
    let prop: { id: string } | null = existing?.[0] ?? null;
    if (!prop) {
      const { data: created, error: pErr } = await context.supabase
        .from("properties")
        .insert({ user_id: context.userId, name: data.name, state: data.state.toUpperCase(), total_area: data.area })
        .select("id")
        .single();
      if (pErr || !created) throw dbError(pErr ?? new Error("Falha ao criar a propriedade"));
      prop = created;
      await audit(context, "property_created", { entityType: "property", entityId: prop.id, propertyId: prop.id });
      await context.supabase.from("properties").update({ activity: data.withCattle ? "ilp" : "plantio" }).eq("id", prop.id);
    }
    const { data: field, error: fErr } = await context.supabase
      .from("fields")
      .insert({
        user_id: context.userId,
        property_id: prop.id,
        name: "Talhão 1",
        area: data.area,
        crop: data.crop,
        estimated_yield: data.estimated_yield ?? null,
      })
      .select("id")
      .single();
    if (fErr || !field) throw dbError(fErr ?? new Error("Falha ao criar o talhão"));
    await audit(context, "field_created", { entityType: "field", entityId: field.id, propertyId: prop.id });

    if (data.price_per_bag && data.price_per_bag > 0) {
      const { error: prErr } = await context.supabase.from("prices").insert({
        user_id: context.userId, crop: data.crop, price_per_bag: data.price_per_bag, date: todayBR(),
      });
      if (prErr) throw dbError(prErr);
      await audit(context, "price_created", { entityType: "price", entityId: null, propertyId: prop.id });
    }
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true, property_id: prop.id, field_id: field.id };
  });

const quickStartRanchInput = z.object({
  name: z.string().trim().min(1).max(120),
  state: z.string().length(2),
  area: z.number().min(0).max(10_000_000).optional().nullable(),
});

// Primeiros passos de quem cria gado: só a fazenda (nome, estado e área de pasto, se souber). Sem cultura, sem talhão.
export const quickStartRanch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => quickStartRanchInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: created, error } = await context.supabase
      .from("properties")
      .insert({ user_id: context.userId, name: data.name, state: data.state.toUpperCase(), total_area: data.area ?? 0 })
      .select("id")
      .single();
    if (error || !created) throw dbError(error ?? new Error("Falha ao criar a fazenda"));
    await audit(context, "property_created", { entityType: "property", entityId: created.id, propertyId: created.id });
    // Opcional: se a coluna de atividade ainda não existe, a fazenda já foi criada e segue valendo a atividade da conta.
    await context.supabase.from("properties").update({ activity: "pecuaria" }).eq("id", created.id);
    return { ok: true, property_id: created.id as string };
  });

export const deleteCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("costs").delete().eq("id", data.id);
    if (error) throw dbError(error);
    await audit(context, "cost_deleted", { entityType: "cost", entityId: data.id });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

// ---------------- Prices ----------------
export const listPrices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("prices")
      .select("*")
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw dbError(error);
    return data ?? [];
  });

const priceInput = z.object({
  id: z.string().uuid().optional(),
  crop: z.string().min(1).max(40),
  price_per_bag: z.number().min(0),
  date: isoDate,
});

export const upsertPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => priceInput.parse(input))
  .handler(async ({ context, data }) => {
    const row = { ...data, user_id: context.userId };
    const { error } = await context.supabase.from("prices").upsert(row);
    if (error) throw dbError(error);
    await audit(context, data.id ? "price_updated" : "price_created", {
      entityType: "price",
      entityId: data.id ?? null,
      propertyId: null,
    });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

export const deletePrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("prices").delete().eq("id", data.id);
    if (error) throw dbError(error);
    await audit(context, "price_deleted", { entityType: "price", entityId: data.id });
    const { resyncAlerts } = await import("@/lib/alerts.server");
    await resyncAlerts(context.supabase, context.userId);
    return { ok: true };
  });

// ---------------- Dashboard snapshot ----------------
export const getFarmSnapshot = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase;
    const [properties, fields, costs, prices] = await Promise.all([
      fetchAll((f, t) => sb.from("properties").select("*").order("id").range(f, t)),
      fetchAll((f, t) => sb.from("fields").select("*").order("id").range(f, t)),
      fetchAll((f, t) => sb.from("costs").select("*").order("id").range(f, t)),
      fetchAll((f, t) => sb.from("prices").select("*").order("id").range(f, t)),
    ]);
    return { properties, fields, costs, prices };
  });
