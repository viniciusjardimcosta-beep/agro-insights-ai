// Server-only: controle central de uso e rate limiting.
// Nenhuma lógica de contagem deve ser duplicada nos endpoints.
//
// Estratégia contra race condition:
// a checagem e o registro acontecem dentro da MESMA função do banco
// (`public.consume_rate_limit`), que serializa requisições concorrentes do
// mesmo (usuário, tipo de evento) com `pg_advisory_xact_lock` antes de contar
// e inserir. O cliente nunca informa user_id — a função usa `auth.uid()`.
import type { SupabaseClient } from "@supabase/supabase-js";

type AnySupabase = SupabaseClient<any, any, any>;

export type UsageEventType = "ai_message" | "ai_timeout" | "diagnostic_ai_generation" | "billing_action" | "photo_ai_read";

/** Limites centrais — ajustáveis sem alterar a arquitetura. */
export const RATE_LIMITS = {
  ai_message: { hour: 30, day: 120 },
  diagnostic_ai_generation: { hour: 0, day: 10 },
  /** Leitura de foto do caderno. O limite mensal (100) fica em notebook-photo.ts; estes seguram abuso. */
  photo_ai_read: { hour: 15, day: 30 },
  /** Ações sensíveis de cobrança (checkout, portal, cancelar/reativar). */
  billing_action: { hour: 20, day: 60 },
} as const satisfies Record<string, { hour: number; day: number }>;

/** Limites de entrada / contexto do Consultor IA. */
export const CHAT_LIMITS = {
  /** Máximo de caracteres por mensagem do usuário. */
  maxUserMessageChars: 4000,
  /**
   * Contexto enviado ao modelo: apenas as N mensagens mais recentes.
   * O histórico persistido NÃO é apagado — só o contexto é limitado.
   */
  maxContextMessages: 12,
  /** Timeout da chamada ao gateway de IA. */
  timeoutMs: 45_000,
} as const;

export const RATE_LIMIT_MESSAGE =
  "Você atingiu o limite temporário de mensagens. Tente novamente mais tarde.";
export const DIAGNOSTIC_RATE_LIMIT_MESSAGE =
  "Você atingiu o limite de diagnósticos deste período. Tente novamente mais tarde.";
export const BILLING_RATE_LIMIT_MESSAGE =
  "Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.";
export const TOO_LONG_MESSAGE =
  "Sua mensagem está muito longa. Resuma a pergunta e tente novamente.";
export const AI_TIMEOUT_MESSAGE =
  "O Consultor está demorando mais que o esperado. Tente novamente.";

export type RateLimitResult = { allowed: boolean; scope: "hour" | "day" | null };

/**
 * Verifica e consome uma unidade do limite, atomicamente.
 * Retorna `allowed: false` quando o limite já foi atingido — nesse caso
 * NENHUM uso é registrado e o modelo não deve ser chamado.
 */
export async function checkRateLimit(
  supabase: AnySupabase,
  eventType: Exclude<UsageEventType, "ai_timeout">,
): Promise<RateLimitResult> {
  const limits = RATE_LIMITS[eventType];
  const { data, error } = await supabase.rpc("consume_rate_limit", {
    _event_type: eventType,
    _hour_limit: limits.hour,
    _day_limit: limits.day,
  });
  if (error) {
    // Falha de infraestrutura não deve virar erro fatal silencioso.
    console.error("[rate-limit] falha ao verificar limite", error.message);
    throw new Error("Não foi possível validar o uso agora. Tente novamente.");
  }
  const res = (data ?? {}) as { allowed?: boolean; scope?: "hour" | "day" | null };
  return { allowed: res.allowed === true, scope: res.scope ?? null };
}

/** Quantos usos o usuário autenticado fez nos últimos `days` dias (leitura direta; RLS limita ao próprio usuário). */
export async function countUsageSince(supabase: AnySupabase, eventType: UsageEventType, days: number): Promise<number> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("event_type", eventType)
    .gte("created_at", since);
  if (error) throw new Error("Não foi possível validar o uso agora. Tente novamente.");
  return count ?? 0;
}

export const PHOTO_RATE_LIMIT_MESSAGE = "Você atingiu o limite de fotos deste período. Tente novamente mais tarde.";
export const PHOTO_MONTHLY_LIMIT_MESSAGE = "Você usou todas as leituras de foto deste mês. Você ainda pode lançar por voz, planilha ou digitando.";

/** Registra um evento técnico (ex.: ai_timeout). Nunca quebra o fluxo principal. */
export async function recordUsage(supabase: AnySupabase, eventType: UsageEventType) {
  const { error } = await supabase.rpc("record_usage_event", { _event_type: eventType });
  if (error) console.error("[rate-limit] falha ao registrar uso", error.message);
}

/** Uso agregado do usuário autenticado — server-side apenas. */
export async function getUsageStatus(
  supabase: AnySupabase,
  eventType: UsageEventType,
): Promise<{ hour: number; day: number }> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("usage_events")
    .select("created_at")
    .eq("event_type", eventType)
    .gte("created_at", since);
  if (error) return { hour: 0, day: 0 };
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const rows = (data ?? []) as { created_at: string }[];
  return {
    hour: rows.filter((r) => new Date(r.created_at).getTime() > hourAgo).length,
    day: rows.length,
  };
}

/**
 * Espelho puro da regra aplicada dentro de `public.consume_rate_limit`.
 * Existe para testes determinísticos — a decisão real acontece no banco.
 */
export function evaluateLimit(
  hourUsed: number,
  dayUsed: number,
  limits: { hour: number; day: number },
): RateLimitResult {
  if (limits.hour > 0 && hourUsed >= limits.hour) return { allowed: false, scope: "hour" };
  if (limits.day > 0 && dayUsed >= limits.day) return { allowed: false, scope: "day" };
  return { allowed: true, scope: null };
}

/** Contexto efetivamente enviado ao modelo (histórico persistido não é alterado). */
export function trimContext<T>(messages: T[], max = CHAT_LIMITS.maxContextMessages): T[] {
  return messages.slice(-max);
}

export function isMessageTooLong(text: string): boolean {
  return text.length > CHAT_LIMITS.maxUserMessageChars;
}


export type DiagnosticQuota = { limit: number; used: number; remaining: number; resetAt: string | null };

/** Quanto resta do limite diário (janela de 24 h) e quando libera mais um. Função pura. */
export function quotaFromRows(createdAts: string[], limit: number, now: number = Date.now()): DiagnosticQuota {
  const dayMs = 24 * 60 * 60 * 1000;
  const live = createdAts.map((c) => new Date(c).getTime()).filter((t) => t > now - dayMs).sort((a, b) => a - b);
  const used = live.length;
  const remaining = Math.max(0, limit - used);
  // Com o limite batido, libera quando o uso que fecha a conta sair da janela de 24 h.
  const resetAt = remaining === 0 && used > 0 ? new Date(live[used - limit] + dayMs).toISOString() : null;
  return { limit, used, remaining, resetAt };
}

/** "Você já gerou 10 diagnósticos nas últimas 24 horas. Libera às 23:10." (horário de Brasília) */
export function diagnosticLimitMessage(q: DiagnosticQuota): string {
  const when = q.resetAt
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(q.resetAt))
    : null;
  return `Você já gerou ${q.used} diagnósticos nas últimas 24 horas (limite de ${q.limit}).${when ? ` Libera às ${when}.` : " Tente novamente mais tarde."}`;
}

export async function getDiagnosticQuota(supabase: AnySupabase): Promise<DiagnosticQuota> {
  const limit = RATE_LIMITS.diagnostic_ai_generation.day;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from("usage_events")
    .select("created_at")
    .eq("event_type", "diagnostic_ai_generation")
    .gte("created_at", since);
  return quotaFromRows(((data ?? []) as { created_at: string }[]).map((r) => r.created_at), limit);
}
