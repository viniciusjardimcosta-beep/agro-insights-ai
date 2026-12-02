// Resumo diário por e-mail. Chamado uma vez por dia por um agendador (pg_cron no Supabase), com
// "Authorization: Bearer <CRON_SECRET>". Sem RESEND_API_KEY, EMAIL_FROM e CRON_SECRET configurados, não faz nada (503).
import { createFileRoute } from "@tanstack/react-router";

const APP_URL = "https://agrointelai.com.br";

export const Route = createFileRoute("/api/public/cron/daily-summary")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        const resendKey = process.env.RESEND_API_KEY;
        const from = process.env.EMAIL_FROM;
        if (!secret || !resendKey || !from) return new Response("not configured", { status: 503 });
        const { safeEqual, groupByPerson, buildSummaryEmail, cancelToken, yesterdayWindow } = await import("@/lib/daily-summary");
        const auth = request.headers.get("authorization") ?? "";
        if (!safeEqual(auth, `Bearer ${secret}`)) return new Response("unauthorized", { status: 401 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const w = yesterdayWindow(new Date());
        const { data: prefs, error } = await db.from("daily_summary_prefs").select("user_id").eq("enabled", true).limit(90);
        if (error) { console.error("[resumo] prefs", error.code); return new Response("error", { status: 500 }); }

        let sent = 0, skipped = 0, failed = 0;
        for (const { user_id: owner } of prefs ?? []) {
          try {
            const { data: claimed } = await db.from("daily_summary_log").upsert({ user_id: owner, day: w.day }, { onConflict: "user_id,day", ignoreDuplicates: true }).select("user_id");
            if (!claimed || claimed.length === 0) { skipped++; continue; }
            const pick = (t: string, cols: string) => db.from(t).select(cols).eq("user_id", owner).gte("created_at", w.from).lt("created_at", w.to).limit(5000);
            const [c, cc, cs, gs, gl, members, u] = await Promise.all([
              pick("costs", "amount, created_by"), pick("cattle_costs", "amount, created_by"), pick("crop_sales", "amount, created_by"),
              pick("cattle_sales", "amount, created_by"), pick("cattle_losses", "created_by"),
              db.from("team_members").select("member_id, display_name").eq("owner_id", owner),
              db.auth.admin.getUserById(owner),
            ]);
            const email = u?.data?.user?.email;
            const entries = [
              ...(c.data ?? []).map((r: any) => ({ kind: "cost" as const, amount: Number(r.amount), by: r.created_by })),
              ...(cc.data ?? []).map((r: any) => ({ kind: "cost" as const, amount: Number(r.amount), by: r.created_by })),
              ...(cs.data ?? []).map((r: any) => ({ kind: "sale" as const, amount: Number(r.amount), by: r.created_by })),
              ...(gs.data ?? []).map((r: any) => ({ kind: "sale" as const, amount: Number(r.amount), by: r.created_by })),
              ...(gl.data ?? []).map((r: any) => ({ kind: "loss" as const, amount: 0, by: r.created_by })),
            ];
            const names: Record<string, string> = {};
            for (const m of members.data ?? []) names[m.member_id] = m.display_name;
            const cancelUrl = `${APP_URL}/api/public/resumo/cancelar?t=${encodeURIComponent(await cancelToken(owner, secret))}`;
            const mail = email ? buildSummaryEmail(groupByPerson(entries, names, owner), w.label, APP_URL, cancelUrl) : null;
            if (!mail) { skipped++; continue; } // sem atividade: não manda (e o registro fica, para não repetir)
            const res = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
              body: JSON.stringify({ from, to: [email], subject: mail.subject, html: mail.html, text: mail.text, headers: { "List-Unsubscribe": `<${cancelUrl}>` } }),
            });
            if (!res.ok) {
              await db.from("daily_summary_log").delete().eq("user_id", owner).eq("day", w.day); // tenta de novo na próxima rodada
              failed++; console.error("[resumo] envio falhou", res.status);
            } else sent++;
          } catch (e) {
            failed++; console.error("[resumo] erro", e instanceof Error ? e.message : "desconhecido");
          }
        }
        return Response.json({ day: w.day, sent, skipped, failed });
      },
    },
  },
});
