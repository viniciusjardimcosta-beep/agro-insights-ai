import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cleanAnswers, validateAnswers, type Answers } from "@/lib/feedback";

const missing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42P01" || e.code === "42883" || e.code === "PGRST202" || e.code === "PGRST205" || /does not exist|could not find/i.test(e.message ?? ""));

/** O questionário só aparece quando a tabela existe (SQL rodado) e a pessoa ainda não respondeu. */
export const getMyFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ available: boolean; answered: boolean }> => {
    const { data, error } = await context.supabase.from("feedback_responses").select("id").eq("user_id", context.userId).maybeSingle();
    if (error) return { available: false, answered: false };
    if (data) return { available: true, answered: true };
    // Quem já ganhou o bônus com este e-mail (conta apagada e recriada) não vê o convite de novo.
    const { data: used, error: usedErr } = await context.supabase.rpc("my_bonus_used");
    return { available: true, answered: !usedErr && used === true };
  });

export const submitFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ answers: z.record(z.string(), z.unknown()) }).parse(input))
  .handler(async ({ context, data }): Promise<{ granted: boolean; already: boolean; trialEndsAt: string | null }> => {
    const answers = data.answers as Answers;
    const errors = validateAnswers(answers);
    if (Object.keys(errors).length > 0) throw new Error("Falta responder alguma pergunta. Confira as marcadas em vermelho.");
    const clean = cleanAnswers(answers);
    const nps = typeof clean.indicaria === "number" ? clean.indicaria : null;
    const { data: res, error } = await context.supabase.rpc("submit_feedback", { _answers: clean, _nps: nps } as any);
    if (error) {
      if (missing(error)) throw new Error("O questionário ainda não está disponível nesta conta. Avise o suporte.");
      console.error("[feedback] falha", { error_code: error.code ?? "unknown" });
      throw new Error("Não consegui salvar suas respostas agora. Tente de novo em instantes.");
    }
    const r = (res ?? {}) as { granted?: boolean; already?: boolean; trial_ends_at?: string | null };
    return { granted: !!r.granted, already: !!r.already, trialEndsAt: r.trial_ends_at ?? null };
  });

export type AdminFeedbackRow = { id: string; created_at: string; name: string | null; email: string | null; nps: number | null; bonus_granted: boolean; answers: Answers };

/** Só administração: respostas do questionário, mais recentes primeiro. */
export const listFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ rows: AdminFeedbackRow[] }> => {
    const { requireAdmin } = await import("@/lib/admin.server");
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data, error } = await db.from("feedback_responses").select("id, user_id, created_at, nps, bonus_granted, answers").order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error("Não foi possível carregar as respostas.");
    const rows = (data ?? []) as { id: string; user_id: string; created_at: string; nps: number | null; bonus_granted: boolean; answers: Answers }[];
    const ids = rows.map((r) => r.user_id);
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, name, email").in("id", ids) : { data: [] };
    const by = new Map(((profiles ?? []) as { id: string; name: string | null; email: string | null }[]).map((p) => [p.id, p]));
    return { rows: rows.map((r) => ({ id: r.id, created_at: r.created_at, nps: r.nps, bonus_granted: r.bonus_granted, answers: r.answers, name: by.get(r.user_id)?.name ?? null, email: by.get(r.user_id)?.email ?? null })) };
  });
