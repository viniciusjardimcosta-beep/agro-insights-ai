// Link de cancelar do e-mail do resumo diário. Assinado (HMAC): só quem recebeu o e-mail consegue usar.
import { createFileRoute } from "@tanstack/react-router";

const page = (msg: string, status = 200) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AgroIntel AI</title><body style="font-family:Arial,sans-serif;max-width:480px;margin:15vh auto;padding:0 16px;color:#14301f"><h2>${msg}</h2><p><a href="https://agrointelai.com.br">Abrir o AgroIntel AI</a></p></body>`, {
    status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });

export const Route = createFileRoute("/api/public/resumo/cancelar")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) return page("Serviço indisponível no momento.", 503);
        const { readCancelToken } = await import("@/lib/daily-summary");
        const id = await readCancelToken(new URL(request.url).searchParams.get("t") ?? "", secret);
        if (!id) return page("Link inválido.", 400);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await (supabaseAdmin as any).from("daily_summary_prefs").upsert({ user_id: id, enabled: false, updated_at: new Date().toISOString() });
        if (error) return page("Não consegui cancelar agora. Tente de novo em instantes.", 500);
        return page("Pronto! Você não receberá mais o resumo diário.");
      },
    },
  },
});
