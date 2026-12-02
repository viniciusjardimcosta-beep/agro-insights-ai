import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { acceptLegalTerms } from "@/lib/account.functions";
import { needsReacceptance, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/privacy";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toUserMessage } from "@/lib/errors";

const PENDING_KEY = "agrointel.pending_terms_accept";

/**
 * Garante que a conta aceitou a versão vigente dos Termos e da Privacidade.
 * - Cadastro com confirmação de e-mail (o aceite marcado na tela é gravado aqui, no primeiro acesso, mesmo em outro aparelho
 *   só se o aviso ainda estiver neste aparelho; senão pede o aceite).
 * - Mudança de versão: pede o aceite uma vez, antes de continuar.
 * Se a consulta falhar, deixa passar (nunca trava quem já usa o app).
 */
export function LegalGate({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["legal-versions"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data, error } = await supabase.from("profiles").select("terms_version, privacy_version").eq("id", u.user.id).maybeSingle();
      if (error) throw error;
      return data ?? { terms_version: null, privacy_version: null };
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const autoTried = useRef(false);
  const need = !!q.data && needsReacceptance(q.data);

  // Quem marcou o aceite no cadastro neste aparelho: grava sem perguntar de novo.
  useEffect(() => {
    if (!need || autoTried.current) return;
    let pending = false;
    try { pending = !!localStorage.getItem(PENDING_KEY); } catch { /* sem armazenamento */ }
    if (!pending) return;
    autoTried.current = true;
    acceptLegalTerms({ data: { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } })
      .then(() => { try { localStorage.removeItem(PENDING_KEY); } catch { /* */ } return qc.invalidateQueries({ queryKey: ["legal-versions"] }); })
      .catch(() => { /* cai no pedido manual */ });
  }, [need, qc]);

  async function accept() {
    setBusy(true);
    try {
      await acceptLegalTerms({ data: { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
      try { localStorage.removeItem(PENDING_KEY); } catch { /* */ }
      await qc.invalidateQueries({ queryKey: ["legal-versions"] });
    } catch (e) {
      toast.error("Não foi possível registrar o aceite", { description: toUserMessage(e) });
    } finally { setBusy(false); }
  }

  if (!need) return <>{children}</>;
  let pending = false;
  try { pending = !!localStorage.getItem(PENDING_KEY); } catch { /* */ }
  if (pending && !autoTried.current) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Carregando…</div>;
  return (
    <div className="grid min-h-screen place-items-center bg-background p-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border bg-card p-5">
        <h1 className="text-lg font-semibold">Termos de Uso e Privacidade atualizados</h1>
        <p className="text-sm text-muted-foreground">
          Para continuar usando o AgroIntel AI, leia e aceite a versão {TERMS_VERSION} dos documentos. Entre as mudanças estão as regras da equipe e do “Indique e ganhe”.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={agree} onCheckedChange={(v) => setAgree(v === true)} className="mt-0.5" />
          <span>
            Li e concordo com os <a href="/termos" target="_blank" rel="noreferrer" className="underline">Termos de Uso</a> e a{" "}
            <a href="/privacidade" target="_blank" rel="noreferrer" className="underline">Política de Privacidade</a>.
          </span>
        </label>
        <Button className="w-full" disabled={!agree || busy} onClick={accept}>{busy ? "Registrando…" : "Aceitar e continuar"}</Button>
      </div>
    </div>
  );
}
