// Server-only: reavalia e persiste os alertas inteligentes do usuário.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  buildIntelligenceSnapshot,
  type DiagnosticLite,
  type ScenarioLite,
} from "@/lib/intelligence";
import {
  buildPersistableAlerts,
  reconcileAlerts,
  type ExistingAlert,
} from "@/lib/alerts-rules";
import { recordAuditEvent } from "@/lib/audit.server";
import { snapshotOfFarm } from "@/lib/farms";
import { fetchAll } from "@/lib/db-utils";
import { cattleAlerts } from "@/lib/cattle-alerts";

type DB = SupabaseClient<Database>;

/**
 * Evita sincronizações concorrentes/duplicadas para o mesmo usuário:
 * chamadas simultâneas compartilham a mesma promise em vez de disparar
 * cascatas de resync. Não há polling — a sincronização segue orientada a eventos.
 */
const inFlight = new Map<string, Promise<{ created: number; updated: number }>>();

export function syncAlertsFor(supabase: DB, userId: string) {
  const running = inFlight.get(userId);
  if (running) return running;
  const p = runSync(supabase, userId).finally(() => {
    inFlight.delete(userId);
  });
  inFlight.set(userId, p);
  return p;
}

async function runSync(supabase: DB, userId: string) {
  const [properties, fields, costs, prices, diagnostics, scenarios, existing] = await Promise.all([
    supabase.from("properties").select("*").order("created_at", { ascending: true }),
    fetchAll((f, t) => supabase.from("fields").select("*").order("id").range(f, t)),
    fetchAll((f, t) => supabase.from("costs").select("*").order("id").range(f, t)),
    fetchAll((f, t) => supabase.from("prices").select("*").order("id").range(f, t)),
    supabase.from("diagnostics").select("*").order("created_at", { ascending: false }).limit(10),
    supabase.from("simulated_scenarios").select("*").order("created_at", { ascending: false }),
    supabase.from("intelligence_alerts").select("*"),
  ]);

  const props = (properties.data ?? []) as { id?: string; name: string }[];
  const mk = (
    sel: { properties?: unknown[] | null; fields?: unknown[] | null; costs?: unknown[] | null },
    useDiagnostics: boolean,
  ) =>
    buildIntelligenceSnapshot({
      properties: (sel.properties ?? []) as { id?: string; name: string }[],
      fields: (sel.fields ?? []) as never,
      costs: (sel.costs ?? []) as never,
      prices: prices as never,
      diagnostics: useDiagnostics ? ((diagnostics.data ?? []) as unknown as DiagnosticLite[]) : [],
      scenarios: (scenarios.data ?? []) as unknown as ScenarioLite[],
    });
  const all = { properties: props, fields: fields as { id: string; property_id?: string | null }[], costs: costs as { field_id: string }[] };

  // Com 2 ou mais fazendas, cada uma tem os próprios alertas (calculados só com os dados dela);
  // com 1 só, é a conta inteira, como antes.
  const incoming =
    props.length >= 2
      ? props.flatMap((p) => buildPersistableAlerts(mk(snapshotOfFarm(all, p.id as string), false), (p.id as string) ?? null))
      : buildPersistableAlerts(mk(all, true), (props[0]?.id as string | undefined) ?? null);
  const cattle = await loadCattleAlerts(supabase);
  const { inserts, updates } = reconcileAlerts(
    (existing.data ?? []) as unknown as ExistingAlert[],
    [...incoming, ...cattle],
    new Date().toISOString(),
  );

  if (inserts.length > 0) {
    const { error } = await supabase
      .from("intelligence_alerts")
      .insert(inserts.map((i) => ({ ...i, user_id: userId })) as never);
    if (error) throw new Error(error.message);
  }
  for (const u of updates) {
    const { error } = await supabase
      .from("intelligence_alerts")
      .update(u.patch as never)
      .eq("id", u.id);
    if (error) throw new Error(error.message);
    // Auditoria de transições relevantes (sem conteúdo do alerta).
    const nextStatus = u.patch['status'] as string | undefined;
    if (nextStatus === "resolved") {
      await recordAuditEvent(supabase, {
        eventType: "alert_resolved_automatically",
        entityType: "alert",
        entityId: u.id,
        metadata: { source: "alerts_sync" },
      });
    } else if (nextStatus === "active") {
      await recordAuditEvent(supabase, {
        eventType: "alert_reactivated",
        entityType: "alert",
        entityId: u.id,
        metadata: { source: "alerts_sync" },
      });
    }
  }

  return { created: inserts.length, updated: updates.length };
}

/** Alertas da pecuária. Sem as tabelas da pecuária (ou sem lotes) não há alerta, e nada quebra. */
async function loadCattleAlerts(supabase: DB) {
  try {
    const sb = supabase as any;
    const lots = await sb.from("cattle_lots").select("*").limit(500);
    if (lots.error || !lots.data || lots.data.length === 0) return [];
    const [costs, sales, losses, weighings] = await Promise.all([
      sb.from("cattle_costs").select("id, lot_id, category, description, amount, date").limit(5000),
      sb.from("cattle_sales").select("*").limit(2000),
      sb.from("cattle_losses").select("*").limit(2000),
      sb.from("cattle_weighings").select("*").limit(5000),
    ]);
    const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); // data de Brasília
    return cattleAlerts(lots.data, costs.data ?? [], sales.data ?? [], losses.error ? [] : losses.data ?? [], weighings.error ? [] : weighings.data ?? [], today);
  } catch (e) {
    console.error("[alertas] pecuária", (e as Error).message);
    return [];
  }
}

/** Reavaliação disparada por mudanças de dados — nunca quebra a operação principal. */
export async function resyncAlerts(supabase: DB, userId: string) {
  try {
    await syncAlertsFor(supabase, userId);
  } catch (err) {
    console.error("[alertas] falha ao reavaliar alertas", (err as Error).message);
  }
}
