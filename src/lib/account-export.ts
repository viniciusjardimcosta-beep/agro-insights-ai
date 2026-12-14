// Montagem (pura) do pacote de exportação de dados do usuário — LGPD.
//
// REGRAS:
// - Somente dados do próprio usuário (as consultas já são filtradas por RLS).
// - Nunca inclui: JWT, tokens, service role, correlation_id, logs técnicos,
//   usage_events, audit_events ou dados de terceiros.
// - `user_id` interno é removido de cada registro: o dono já é identificado
//   uma única vez no bloco `profile`.

export const EXPORT_VERSION = "1.2";

/** Chaves nunca exportadas, mesmo que existam nas linhas do banco. */
export const FORBIDDEN_EXPORT_KEYS = [
  "user_id",
  "correlation_id",
  "token",
  "access_token",
  "refresh_token",
  "authorization",
  "jwt",
  "service_role",
  "password",
  "senha",
  "secret",
  // Identificadores internos de gateway não interessam ao titular.
  "provider",
  "provider_customer_id",
  "provider_subscription_id",
] as const;

const FORBIDDEN = new Set<string>(FORBIDDEN_EXPORT_KEYS as readonly string[]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export function stripForbidden<T extends Row>(row: T): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (FORBIDDEN.has(k.toLowerCase())) continue;
    out[k] = v;
  }
  return out;
}

const clean = (rows: Row[] | null | undefined) => (rows ?? []).map(stripForbidden);

export type ExportSource = {
  /** conta de administração: o status efetivo da assinatura sai como "admin" */
  isAdmin?: boolean;
  profile: Row | null;
  properties: Row[] | null;
  fields: Row[] | null;
  costs: Row[] | null;
  prices: Row[] | null;
  diagnostics: Row[] | null;
  scenarios: Row[] | null;
  alerts: Row[] | null;
  threads: Row[] | null;
  messages: Row[] | null;
  /** Pecuária (opcional: só existe quando o módulo está no banco). */
  cattleLots?: Row[] | null;
  cattleCosts?: Row[] | null;
  cattleSales?: Row[] | null;
  cattleLosses?: Row[] | null;
  cattleWeighings?: Row[] | null;
  /** Indique e ganhe: só as indicações feitas por mim (sem dados do indicado). */
  referrals?: Row[] | null;
  /** Venda de safra e equipe (opcionais: só existem depois do SQL da equipe). */
  cropSales?: Row[] | null;
  team?: Row[] | null;
  /** Assinatura do titular — sem identificadores internos de gateway. */
  subscription?: Row | null;
};

export type ExportPayload = {
  export_version: string;
  generated_at: string;
  profile: Row;
  properties: Row[];
  fields: Row[];
  costs: Row[];
  prices: Row[];
  diagnostics: Row[];
  scenarios: Row[];
  alerts: Row[];
  ai_threads: Row[];
  cattle_lots: Row[];
  cattle_costs: Row[];
  cattle_sales: Row[];
  cattle_losses: Row[];
  cattle_weighings: Row[];
  indicacoes: Row[];
  crop_sales: Row[];
  team: Row[];
  subscription: Row | null;
};

/** Monta o JSON estruturado e versionado entregue ao usuário. */
export function buildExportPayload(src: ExportSource, generatedAt = new Date().toISOString()): ExportPayload {
  const messagesByThread = new Map<string, Row[]>();
  for (const m of src.messages ?? []) {
    const tid = String((m as Row)["thread_id"] ?? "");
    const list = messagesByThread.get(tid) ?? [];
    const row = stripForbidden(m);
    delete row["thread_id"];
    list.push(row);
    messagesByThread.set(tid, list);
  }

  const threads = (src.threads ?? []).map((t) => {
    const row = stripForbidden(t);
    row["messages"] = messagesByThread.get(String(t["id"] ?? "")) ?? [];
    return row;
  });

  // "Lançado por": troca o identificador interno de quem lançou pelo nome dado na equipe.
  const nameById = new Map<string, string>();
  for (const m of src.team ?? []) nameById.set(String(m["member_id"]), String(m["display_name"] ?? ""));
  const withActor = (rows: Row[] | null | undefined) =>
    (rows ?? []).map((r) => {
      const row = stripForbidden(r);
      const by = row["created_by"] as string | null | undefined;
      delete row["created_by"];
      if (by && nameById.has(by)) row["lancado_por"] = nameById.get(by);
      return row;
    });

  return {
    export_version: EXPORT_VERSION,
    generated_at: generatedAt,
    profile: src.profile ? stripForbidden(src.profile) : {},
    properties: clean(src.properties),
    fields: clean(src.fields),
    costs: withActor(src.costs),
    prices: clean(src.prices),
    diagnostics: clean(src.diagnostics),
    scenarios: clean(src.scenarios),
    alerts: clean(src.alerts),
    ai_threads: threads,
    cattle_lots: clean(src.cattleLots),
    cattle_costs: withActor(src.cattleCosts),
    cattle_sales: withActor(src.cattleSales),
    cattle_losses: withActor(src.cattleLosses),
    cattle_weighings: clean(src.cattleWeighings),
    indicacoes: (src.referrals ?? []).map((r) => ({ situacao: ({ pending: "amigo entrou, ainda não assinou", qualified: "amigo assinou, desconto aguardando", rewarding: "desconto sendo aplicado", rewarded: "desconto aplicado", void: "cancelada" } as Record<string, string>)[String(r["status"])] ?? String(r["status"]), desconto_centavos: r["credit_cents"], criada_em: r["created_at"] })),
    crop_sales: withActor(src.cropSales),
    team: (src.team ?? []).map((m) => ({
      nome: m["display_name"], perfil: m["profile"], permissoes: m["permissions"], desde: m["created_at"],
      // Onde pode lançar: "todas" ou os nomes das fazendas liberadas.
      fazendas: Array.isArray(m["property_ids"]) && (m["property_ids"] as string[]).length > 0
        ? (m["property_ids"] as string[]).map((id) => String((src.properties ?? []).find((p) => p["id"] === id)?.["name"] ?? "fazenda removida"))
        : "todas",
    })),
    subscription: src.subscription ? withEffectiveStatus(stripForbidden(src.subscription), src.isAdmin === true) : null,
  };
}

export function exportFileName(generatedAt = new Date()): string {
  // Horário de Brasília (não UTC): às 21h52 de 29/11 o arquivo não pode dizer 30/11.
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(generatedAt).map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  const iso = `${p.year}-${p.month}-${p.day}-${p.hour}-${p.minute}-${p.second}`;
  return `da-porteira-meus-dados-${iso}.json`;
}

/** Acrescenta o status "de verdade" (teste vencido = expired) ao lado do status gravado no banco. */
function withEffectiveStatus(sub: Record<string, unknown>, isAdmin = false): Record<string, unknown> {
  const stored = String(sub.status ?? "");
  const trialEnd = typeof sub.trial_ends_at === "string" ? Date.parse(sub.trial_ends_at) : NaN;
  const expired = stored === "trialing" && Number.isFinite(trialEnd) && trialEnd < Date.now();
  return { ...sub, effective_status: isAdmin ? "admin" : expired ? "expired" : stored };
}
