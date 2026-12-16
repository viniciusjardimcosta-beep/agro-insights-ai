import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { isExistingAccountSignUp, MIN_PASSWORD_LENGTH, parseAuthLinkError, translateAuthError } from "@/lib/auth-errors";
import { ArrowLeft, Eye, EyeOff, Sprout } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { logClientAuditEvent } from "@/lib/audit.functions";
import { captureMessage, setMonitoringUser } from "@/lib/monitoring";
import { Checkbox } from "@/components/ui/checkbox";
import { acceptLegalTerms } from "@/lib/account.functions";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/privacy";
import { INVITE_STORAGE_KEY } from "@/lib/team";
import { REFERRAL_STORAGE_KEY, normalizeReferralCode } from "@/lib/referral";
import { track } from "@/lib/tracking";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Da Porteira" },
      { name: "description", content: "Acesse sua conta no Da Porteira." },
    ],
  }),
  // /auth?modo=criar abre direto a aba "Criar conta" (botões "Começar" da página inicial).
  validateSearch: (s: Record<string, unknown>): { modo?: "criar"; convite?: string; ind?: string } => {
    const ind = typeof s.ind === "string" ? normalizeReferralCode(s.ind) ?? undefined : undefined;
    const convite = typeof s.convite === "string" && s.convite.length >= 20 && s.convite.length <= 200 ? s.convite : undefined;
    return { ...(s.modo === "criar" || convite || ind ? { modo: "criar" as const } : {}), ...(convite ? { convite } : {}), ...(ind ? { ind } : {}) };
  },
  ssr: false,
  component: AuthPage,
});

function InviteNotice() {
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
      <p className="font-medium">Você recebeu um convite para trabalhar na equipe de uma fazenda.</p>
      <p className="mt-1 text-muted-foreground">
        Crie sua conta com um e-mail que ainda não tenha cadastro no Da Porteira. Depois, confirme o e-mail e entre pelo
        aplicativo: você entra na equipe automaticamente (neste mesmo aparelho). Se confirmar em outro aparelho, abra o
        link do convite de novo.
      </p>
    </div>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const { modo, convite, ind } = Route.useSearch();
  // Indique e ganhe: guarda o código do link para a conta nova registrar a indicação depois do login.
  useEffect(() => {
    if (!ind) return;
    try { localStorage.setItem(REFERRAL_STORAGE_KEY, ind); } catch { /* sem armazenamento */ }
  }, [ind]);
  // Convite da equipe: guarda o código para a conta nova se vincular ao dono depois do login.
  useEffect(() => {
    if (!convite) return;
    try { localStorage.setItem(INVITE_STORAGE_KEY, convite); } catch { /* sem armazenamento: o link ainda pode ser aberto de novo */ }
  }, [convite]);
  const [showPw, setShowPw] = useState(false);
  // Veio de um convite da equipe (link novo ou código guardado neste aparelho)?
  const [hasInvite, setHasInvite] = useState(!!convite);
  useEffect(() => {
    if (convite) { setHasInvite(true); return; }
    try { setHasInvite(!!localStorage.getItem(INVITE_STORAGE_KEY)); } catch { /* sem armazenamento */ }
  }, [convite]);
  const [tab, setTab] = useState(modo === "criar" ? "signup" : "signin");
  // O título da aba do navegador acompanha a aba do formulário.
  useEffect(() => {
    document.title = tab === "signup" ? "Criar conta — Da Porteira" : "Entrar — Da Porteira";
  }, [tab]);
  const [loading, setLoading] = useState(false);
  // Link do e-mail que falhou (expirado, já usado): mostra o motivo em vez de cair em silêncio na tela de entrar.
  useEffect(() => {
    const r = parseAuthLinkError(window.location.hash, window.location.search);
    if (!r) return;
    captureMessage(`auth link error: ${r.code}`);
    toast.error("Link do e-mail não funcionou", { description: r.message, duration: 12000 });
    setTab("signin");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  // Checkbox NUNCA pré-marcado: o aceite é ação explícita do usuário.
  const [accepted, setAccepted] = useState(false);
  // Recuperação de senha: o link do e-mail volta para /auth com "type=recovery".
  // Nesse caso NÃO redirecionamos para o painel; mostramos o formulário de nova senha.
  const recoveryRef = useRef(
    typeof window !== "undefined" && /type=recovery/.test(window.location.hash),
  );
  const [recovering, setRecovering] = useState(recoveryRef.current);
  const [forgot, setForgot] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (mounted && data.user && !recoveryRef.current) {
        navigate({ to: "/dashboard", replace: true });
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        recoveryRef.current = true;
        setRecovering(true);
        return;
      }
      if (session?.user && !recoveryRef.current) navigate({ to: "/dashboard", replace: true });
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resendWait, setResendWait] = useState(0);

  useEffect(() => {
    if (resendWait <= 0) return;
    const t = setTimeout(() => setResendWait((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendWait]);

  async function resendConfirmation() {
    if (!pendingEmail || resendWait > 0) return;
    setResendWait(60);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: pendingEmail,
      options: { emailRedirectTo: `${window.location.origin}/auth` },
    });
    if (error) {
      toast.error("Não foi possível reenviar", { description: translateAuthError(error.message) });
      return;
    }
    toast.success("E-mail reenviado", { description: `Veja a caixa de entrada e o spam de ${pendingEmail}. Pode levar alguns minutos.` });
  }

  async function handleSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(fd.get("email")),
      password: String(fd.get("password")),
    });
    setLoading(false);
    if (error) {
      // login_failure: apenas o código do erro. Nunca e-mail, senha ou token.
      captureMessage("login_failure", { errorCode: "AUTH_SIGN_IN_FAILED", route: "/auth" });
      toast.error("Não foi possível entrar", { description: translateAuthError(error.message) });
      if (/email not confirmed/i.test(error.message)) setPendingEmail(String(fd.get("email")).trim());
      return;
    }
    const { data: sessionData } = await supabase.auth.getUser();
    if (sessionData.user) setMonitoringUser({ id: sessionData.user.id });
    void logClientAuditEvent({ data: { eventType: "login_success", source: "auth" } }).catch(() => {});
    if (window.localStorage.getItem("agrointel.pending_terms_accept")) {
      // O aviso só sai depois que o aceite foi gravado; se falhar, tenta de novo no próximo login.
      void acceptLegalTerms({
        data: { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION },
      })
        .then(() => window.localStorage.removeItem("agrointel.pending_terms_accept"))
        .catch(() => {});
    }
    toast.success("Bem-vindo de volta!");
  }

  async function handleForgot(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(String(fd.get("email")), {
      redirectTo: `${window.location.origin}/auth`,
    });
    setLoading(false);
    if (error) {
      toast.error("Não foi possível enviar o e-mail", { description: translateAuthError(error.message) });
      return;
    }
    // Mensagem neutra: não revela se o e-mail existe.
    toast.success("Verifique seu e-mail", {
      description: "Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.",
    });
    setForgot(false);
  }

  async function handleNewPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password"));
    if (password !== String(fd.get("confirm"))) {
      toast.error("As senhas não conferem");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      toast.error("Não foi possível alterar a senha", { description: translateAuthError(error.message) });
      return;
    }
    toast.success("Senha alterada!");
    recoveryRef.current = false;
    setRecovering(false);
    window.history.replaceState(null, "", window.location.pathname);
    navigate({ to: "/dashboard", replace: true });
  }

  async function handleSignUp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!accepted) {
      toast.error("Aceite necessário", {
        description: "É preciso concordar com os Termos de Uso e a Política de Privacidade.",
      });
      return;
    }
    const password = String(fd.get("password"));
    if (password.length < MIN_PASSWORD_LENGTH) {
      toast.error("Senha curta", { description: `Use pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }
    const email = String(fd.get("email")).trim();
    setLoading(true);
    const { data: signUpData, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth`,
        data: { name: String(fd.get("name") || "") },
      },
    });
    setLoading(false);
    if (error) {
      toast.error("Não foi possível criar a conta", { description: translateAuthError(error.message) });
      return;
    }
    // E-mail que já tem conta: o serviço responde "sucesso" sem criar nada. Avisamos e não gravamos aceite.
    if (isExistingAccountSignUp(signUpData)) {
      toast.error("Este e-mail já tem cadastro", {
        description: "Entre na aba “Entrar” ou use “Esqueci minha senha”.",
      });
      return;
    }
    // Quando a sessão já vem no cadastro, o aceite é gravado imediatamente.
    if (signUpData.session) {
      await acceptLegalTerms({
        data: { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION },
      }).catch(() => {
        window.localStorage.setItem("agrointel.pending_terms_accept", "1");
      });
    } else {
      // Sem sessão (confirmação por e-mail): grava no primeiro login.
      window.localStorage.setItem("agrointel.pending_terms_accept", "1");
    }
    if (!signUpData.session) setPendingEmail(email);
    track("CompleteRegistration");
    toast.success("Conta criada!", {
      description: signUpData.session
        ? "Bem-vindo!"
        : `Enviamos um e-mail de confirmação para ${email}. Confirme e depois entre.`,
    });
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-sidebar p-12 text-sidebar-foreground md:flex">
        <div className="flex items-center gap-2 text-xl font-bold">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <Sprout className="h-5 w-5" />
          </span>
          Da Porteira
        </div>
        <div className="space-y-4">
          <h2 className="text-3xl font-bold">Decisões mais inteligentes na sua lavoura.</h2>
          <p className="text-sidebar-foreground/80">
            Acompanhe lucro por hectare, simule preços e pergunte ao Consultor IA o que importa para a sua safra.
          </p>
        </div>
        <p className="text-sm text-sidebar-foreground/60">© {new Date().getFullYear()} Da Porteira</p>
      </div>

      <div className="flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Voltar para o site
          </Link>
          <div className="mb-8 flex items-center gap-2 md:hidden">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Sprout className="h-5 w-5" />
            </span>
            <span className="text-xl font-bold">Da Porteira</span>
          </div>
          {recovering ? (
            <form onSubmit={handleNewPassword} className="space-y-4">
              <h1 className="text-xl font-semibold">Criar nova senha</h1>
              <div className="space-y-2">
                <Label htmlFor="np-password">Nova senha</Label>
                <Input id="np-password" name="password" type="password" minLength={MIN_PASSWORD_LENGTH} required autoComplete="new-password" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="np-confirm">Confirmar nova senha</Label>
                <Input id="np-confirm" name="confirm" type="password" minLength={MIN_PASSWORD_LENGTH} required autoComplete="new-password" />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Salvando..." : "Salvar nova senha"}
              </Button>
            </form>
          ) : forgot ? (
            <form onSubmit={handleForgot} className="space-y-4">
              <h1 className="text-xl font-semibold">Recuperar senha</h1>
              <p className="text-sm text-muted-foreground">
                Informe seu e-mail e enviaremos um link para criar uma nova senha.
              </p>
              <div className="space-y-2">
                <Label htmlFor="fp-email">E-mail</Label>
                <Input id="fp-email" name="email" type="email" required autoComplete="email" />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Enviando..." : "Enviar link"}
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setForgot(false)}>
                Voltar
              </Button>
            </form>
          ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Entrar</TabsTrigger>
              <TabsTrigger value="signup">Criar conta</TabsTrigger>
            </TabsList>

            {pendingEmail && (
              <div role="status" className="mt-4 rounded-md border bg-muted/50 p-3 text-sm">
                <p>
                  Enviamos um e-mail de confirmação para <strong>{pendingEmail}</strong>. Pode levar alguns minutos; olhe também o spam.
                </p>
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={resendConfirmation} disabled={resendWait > 0}>
                  {resendWait > 0 ? `Reenviar em ${resendWait}s` : "Reenviar e-mail de confirmação"}
                </Button>
              </div>
            )}

            <TabsContent value="signin" className="mt-6">
              <form onSubmit={handleSignIn} className="space-y-4">
                {hasInvite && <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">Entre com a conta que você criou pelo convite. Você entra na equipe automaticamente.</p>}
                <div className="space-y-2">
                  <Label htmlFor="si-email">E-mail</Label>
                  <Input id="si-email" name="email" type="email" required autoComplete="email" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="si-password">Senha</Label>
                  <Input id="si-password" name="password" type="password" required autoComplete="current-password" />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Entrando..." : "Entrar"}
                </Button>
                <button
                  type="button"
                  onClick={() => setForgot(true)}
                  className="w-full text-center text-sm text-primary underline"
                >
                  Esqueci minha senha
                </button>
              </form>
            </TabsContent>

            <TabsContent value="signup" className="mt-6">
              <form onSubmit={handleSignUp} className="space-y-4">
                {hasInvite ? <InviteNotice /> : <p className="text-sm font-medium text-primary">7 dias grátis para testar.</p>}
                <div className="space-y-2">
                  <Label htmlFor="su-name">Nome</Label>
                  <Input id="su-name" name="name" type="text" required autoComplete="name" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="su-email">E-mail</Label>
                  <Input id="su-email" name="email" type="email" required autoComplete="email" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="su-password">Senha</Label>
                  <div className="relative">
                    <Input id="su-password" name="password" type={showPw ? "text" : "password"} minLength={MIN_PASSWORD_LENGTH} required autoComplete="new-password" className="pr-10" />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">Mínimo de {MIN_PASSWORD_LENGTH} caracteres.</p>
                </div>
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="su-terms"
                    checked={accepted}
                    onCheckedChange={(v) => setAccepted(v === true)}
                  />
                  <Label htmlFor="su-terms" className="text-sm font-normal leading-snug">
                    Li e concordo com os{" "}
                    <a href="/termos" target="_blank" rel="noreferrer" className="text-primary underline">
                      Termos de Uso
                    </a>{" "}
                    e a{" "}
                    <a href="/privacidade" target="_blank" rel="noreferrer" className="text-primary underline">
                      Política de Privacidade
                    </a>
                    .
                  </Label>
                </div>
                <Button type="submit" className="w-full" disabled={loading || !accepted}>
                  {loading ? "Criando..." : "Criar conta"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
          )}
        </div>
      </div>
    </div>
  );
}