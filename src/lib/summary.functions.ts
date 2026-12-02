import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const missing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find/i.test(e.message ?? ""));

export const getSummaryPref = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ available: boolean; enabled: boolean }> => {
    const { data, error } = await (context.supabase as any).from("daily_summary_prefs").select("enabled").eq("user_id", context.userId).maybeSingle();
    if (error) return { available: !missing(error), enabled: false };
    return { available: true, enabled: data?.enabled === true };
  });

export const setSummaryPref = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ enabled: z.boolean() }).parse(i))
  .handler(async ({ context, data }) => {
    const { error } = await (context.supabase as any).from("daily_summary_prefs").upsert({ user_id: context.userId, enabled: data.enabled, updated_at: new Date().toISOString() });
    if (error) throw new Error("Não consegui salvar agora. Tente de novo em instantes.");
    return { enabled: data.enabled };
  });
