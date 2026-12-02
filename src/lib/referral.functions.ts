import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dbError } from "@/lib/db-utils";
import { normalizeReferralCode, summarizeReferrals, type ReferralStatus } from "@/lib/referral";

/** Meu código + resumo (sem nomes de ninguém). Roda com o login do usuário. */
export const getMyReferral = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase;
    const { data: code, error } = await sb.rpc("my_referral_code");
    if (error) throw dbError(error);
    const { data: rows, error: e2 } = await sb.from("referrals").select("status, credit_cents").eq("referrer_id", context.userId);
    if (e2) throw dbError(e2);
    return { code: String(code), ...summarizeReferrals((rows ?? []) as { status: ReferralStatus; credit_cents: number | null }[]) };
  });

/** Registra "fui indicado por este código" (conta nova, uma única vez). */
export const claimReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ code: z.string().max(40) }).parse(i))
  .handler(async ({ context, data }): Promise<{ result: string }> => {
    const code = normalizeReferralCode(data.code);
    if (!code) return { result: "invalid" };
    const { data: res, error } = await context.supabase.rpc("claim_referral", { _code: code });
    if (error) throw dbError(error);
    return { result: String(res) };
  });
