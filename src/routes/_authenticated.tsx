import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, MapPinned, Sprout, Banknote, TrendingUp, FileBarChart, Bot, LogOut, Activity, FlaskConical, Brain, BellRing, Settings, ShieldCheck, Menu, Beef, UserRound } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useQuery } from "@tanstack/react-query";
import { listAlerts } from "@/lib/alerts.functions";
import { countUnacknowledged } from "@/lib/alerts-rules";
import { supabase } from "@/integrations/supabase/client";
import { logClientAuditEvent } from "@/lib/audit.functions";
import { clearMonitoringUser } from "@/lib/monitoring";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useSubscription } from "@/hooks/use-subscription";
import { amIAdmin } from "@/lib/admin.functions";
import { getActivities } from "@/lib/cattle.functions";
import { listProperties } from "@/lib/data.functions";
import { FarmContext, FarmSelector, type Farm } from "@/lib/farm-selection";
import { ALL_FARMS, resolveSelected, viewFlags } from "@/lib/farms";
import { isLavouraOnlyPath, ranchRedirect } from "@/lib/ranch-redirect";
import { FeedbackBonusButton, useFeedbackOffer } from "@/components/feedback-bonus";
import { AccountMenu } from "@/components/account-menu";
import { TeamShell } from "@/components/team-shell";
import { acceptTeamInvite, getMyTeam } from "@/lib/team.functions";
import { INVITE_STORAGE_KEY } from "@/lib/team";
import { REFERRAL_STORAGE_KEY, CLAIM_MESSAGES } from "@/lib/referral";
import { claimReferral } from "@/lib/referral.functions";
import { toUserMessage } from "@/lib/errors";
import { LegalGate } from "@/components/legal-gate";

const FARM_KEY = "agro-fazenda-escolhida";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthLayout,
});

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/inteligencia", label: "Inteligência", icon: Brain },
  { to: "/alertas", label: "Alertas", icon: BellRing },
  { to: "/propriedades", label: "Fazendas", icon: MapPinned },
  { to: "/talhoes", label: "Talhões", icon: Sprout },
  { to: "/custos", label: "Custos", icon: Banknote },
  { to: "/precos", label: "Preços", icon: TrendingUp },
  { to: "/relatorios", label: "Relatórios", icon: FileBarChart },
  { to: "/diagnostico", label: "Diagnóstico", icon: Activity },
  { to: "/simulador", label: "Simulador", icon: FlaskConical },
  { to: "/consultor", label: "Consultor IA", icon: Bot },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
] as const;

/** Só aparece para quem ligou a pecuária em Configurações (teste fechado). */
const PECUARIA_ITEM = { to: "/pecuaria", label: "Pecuária", icon: Beef } as const;

/** Atalhos fixos no menu de baixo do celular; as demais telas ficam em "Mais". */
const MOBILE_MAIN = ["/dashboard", "/custos", "/talhoes", "/alertas"] as const;

/** Quem só cria gado vê só o que usa: o resto (talhões, preços de cultura, simulador...) é de lavoura. */
const RANCH_ONLY_NAV: readonly string[] = ["/dashboard", "/propriedades", "/consultor", "/configuracoes"];
const RANCH_ONLY_MOBILE = ["/dashboard", "/pecuaria", "/propriedades"] as const;

/**
 * Porta de entrada: aceita o convite da equipe guardado no aparelho (se houver) e decide qual app mostrar.
 * Funcionário vê o app enxuto (TeamShell); dono e demais contas veem o app completo, como sempre.
 * Se a consulta falhar, a conta é tratada como dona (nunca trava quem já usa o app).
 */
function AuthLayout() {
  const queryClient = useQueryClient();
  const [accepting, setAccepting] = useState(() => {
    try { return !!localStorage.getItem(INVITE_STORAGE_KEY); } catch { return false; }
  });
  useEffect(() => {
    let token: string | null = null;
    try { token = localStorage.getItem(INVITE_STORAGE_KEY); } catch { /* sem armazenamento */ }
    if (!token) { setAccepting(false); return; }
    acceptTeamInvite({ data: { token } })
      .then((r) => toast.success(`Você entrou na equipe como ${r.name}.`))
      .catch((e) => toast.error("Não foi possível entrar na equipe", { description: toUserMessage(e) }))
      .finally(async () => {
        try { localStorage.removeItem(INVITE_STORAGE_KEY); } catch { /* sem armazenamento */ }
        await queryClient.invalidateQueries({ queryKey: ["my-team"] });
        setAccepting(false);
      });
  }, [queryClient]);
  // Indique e ganhe: registra quem indicou (uma vez) e limpa o código guardado, qualquer que seja o resultado.
  useEffect(() => {
    let code: string | null = null;
    try { code = localStorage.getItem(REFERRAL_STORAGE_KEY); } catch { /* sem armazenamento */ }
    if (!code) return;
    claimReferral({ data: { code } })
      .then((r) => { if (r.result === "ok") toast.success(CLAIM_MESSAGES.ok); })
      .catch(() => { /* tenta de novo no próximo acesso */ return "retry"; })
      .then((r) => { if (r !== "retry") { try { localStorage.removeItem(REFERRAL_STORAGE_KEY); } catch { /* */ } } });
  }, []);
  const teamQ = useQuery({ queryKey: ["my-team"], queryFn: () => getMyTeam(), staleTime: 60_000, enabled: !accepting });
  if (accepting || teamQ.isLoading) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Carregando…</div>;
  }
  if (teamQ.data?.is_member) return <LegalGate><TeamShell me={teamQ.data} /></LegalGate>;
  return <LegalGate><OwnerLayout /></LegalGate>;
}

function OwnerLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const queryClient = useQueryClient();
  const [moreOpen, setMoreOpen] = useState(false);
  const alertsQ = useQuery({ queryKey: ["alerts"], queryFn: () => listAlerts(), staleTime: 30_000 });
  // Apenas UX: a autorização real é feita no servidor em cada função admin.
  const adminQ = useQuery({ queryKey: ["admin", "me"], queryFn: () => amIAdmin(), staleTime: 300_000 });
  const activitiesQ = useQuery({ queryKey: ["activities"], queryFn: () => getActivities(), staleTime: 300_000 });
  const propsQ = useQuery({ queryKey: ["properties"], queryFn: () => listProperties(), staleTime: 60_000 });
  const farms = ((propsQ.data ?? []) as Farm[]).slice().reverse(); // mais antiga primeiro
  const [pickedId, setPickedId] = useState<string>(ALL_FARMS);
  // Lembra a fazenda escolhida neste aparelho (só conveniência; se falhar, volta para "todas").
  useEffect(() => {
    try { setPickedId(localStorage.getItem(FARM_KEY) || ALL_FARMS); } catch { /* sem armazenamento */ }
  }, []);
  const selected = farms.length >= 2 ? resolveSelected(farms, pickedId) : null;
  const selectedId = selected?.id ?? ALL_FARMS;
  function setSelectedId(id: string) {
    setPickedId(id);
    try { localStorage.setItem(FARM_KEY, id); } catch { /* sem armazenamento */ }
  }
  const account = { lavoura: activitiesQ.data?.lavoura ?? true, pecuaria: activitiesQ.data?.pecuaria ?? false };
  const flags = viewFlags(farms, selected, account);
  const { lavoura, pecuaria } = flags;
  // Só depois de saber a atividade da conta (antes disso o padrão é lavoura e nunca redireciona).
  const ranchTarget = activitiesQ.data ? ranchRedirect(pathname, lavoura) : null;
  // Não desenha a tela de lavoura enquanto a atividade da conta carrega (ou enquanto vai redirecionar): evita a "piscada".
  const holdOutlet = !!ranchTarget || ((activitiesQ.isLoading || propsQ.isLoading) && isLavouraOnlyPath(pathname));
  useEffect(() => {
    if (ranchTarget) void navigate({ to: ranchTarget, replace: true });
  }, [ranchTarget, navigate]);
  const mobileMain: readonly string[] = lavoura ? MOBILE_MAIN : RANCH_ONLY_MOBILE;
  const navItems = (() => {
    const base: (typeof NAV)[number][] = NAV.filter((n) => lavoura || RANCH_ONLY_NAV.includes(n.to));
    const list: ((typeof NAV)[number] | typeof PECUARIA_ITEM)[] = [...base];
    if (pecuaria) list.splice(lavoura ? base.findIndex((n) => n.to === "/custos") + 1 : 1, 0, PECUARIA_ITEM);
    return list;
  })();
  const alertCount = countUnacknowledged((alertsQ.data ?? []) as unknown as { status: "active" | "acknowledged" | "resolved" }[]);

  async function logout() {
    // Auditoria antes do signOut: depois o token deixa de existir.
    await logClientAuditEvent({ data: { eventType: "logout", source: "sidebar" } }).catch(() => {});
    clearMonitoringUser();
    await queryClient.cancelQueries();
    queryClient.clear();
    try { localStorage.removeItem(FARM_KEY); } catch { /* sem armazenamento */ }
    await supabase.auth.signOut();
    toast.success("Você saiu da conta.");
    navigate({ to: "/auth", replace: true });
  }

  return (
    <FarmContext.Provider value={{ farms, selectedId, selected, setSelectedId, flags }}>
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex h-16 shrink-0 items-center gap-2 px-6 text-lg font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <Sprout className="h-4 w-4" />
          </span>
          AgroIntel <span className="text-sidebar-primary">AI</span>
        </div>
        <FarmSelector className="shrink-0 px-3 pt-3" />
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const active = pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                }`}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
                {item.to === "/alertas" && alertCount > 0 && (
                  <span className="ml-auto rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-destructive-foreground">
                    {alertCount}
                  </span>
                )}
              </Link>
            );
          })}
          {adminQ.data?.isAdmin && (
            <Link
              to="/admin"
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                pathname.startsWith("/admin")
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Administração
            </Link>
          )}
        </nav>
        <div className="shrink-0 border-t border-sidebar-border p-3">
          <AccountMenu
            onLogout={logout}
            trigger={(open) => (
              <Button
                variant="ghost"
                onClick={open}
                className="w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <UserRound className="mr-2 h-4 w-4" /> Minha conta
              </Button>
            )}
          />
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background px-4 md:hidden">
        <Link to="/dashboard" className="flex items-center gap-2 font-bold">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-foreground">
            <Sprout className="h-4 w-4" />
          </span>
          <span className="hidden min-[400px]:inline">AgroIntel AI</span>
        </Link>
        <FarmSelector className="mx-2 min-w-0 flex-1" />
        <AccountMenu
          onLogout={logout}
          trigger={(open) => (
            <Button variant="ghost" size="icon" aria-label="Minha conta" className="shrink-0" onClick={open}>
              <UserRound className="h-5 w-5" />
            </Button>
          )}
        />
      </header>

      <main className="md:ml-64">
        <div className="container mx-auto max-w-7xl px-4 py-6 pb-24 md:px-8 md:pb-10">
          <SubscriptionBanner />
          {holdOutlet ? <div className="py-16 text-center text-sm text-muted-foreground">Carregando…</div> : <Outlet />}
        </div>
      </main>

      {/* Mobile bottom nav: 4 atalhos + "Mais" com todas as telas */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t bg-background py-2 md:hidden">
        {mobileMain.map((to) => {
          const item = navItems.find((n) => n.to === to);
          if (!item) return null;
          const active = pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`relative flex min-w-14 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-medium ${
                active ? "text-primary" : "text-muted-foreground"
              }`}
            >
              <item.icon className="h-5 w-5" />
              {item.label}
              {item.to === "/alertas" && alertCount > 0 && (
                <span className="absolute right-1 top-0 rounded-full bg-destructive px-1.5 text-[10px] font-semibold leading-4 text-destructive-foreground">
                  {alertCount}
                </span>
              )}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`flex min-w-14 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-medium ${
            mobileMain.some((to) => pathname.startsWith(to)) ? "text-muted-foreground" : "text-primary"
          }`}
        >
          <Menu className="h-5 w-5" />
          Mais
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl pb-8 md:hidden">
          <SheetHeader><SheetTitle>Todas as telas</SheetTitle></SheetHeader>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {navItems.map((item) => {
              const active = pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center text-xs font-medium ${
                    active ? "border-primary bg-primary/10 text-primary" : "text-foreground"
                  }`}
                >
                  <item.icon className="h-6 w-6" />
                  {item.label}
                </Link>
              );
            })}
            {adminQ.data?.isAdmin && (
              <Link
                to="/admin"
                onClick={() => setMoreOpen(false)}
                className="flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center text-xs font-medium"
              >
                <ShieldCheck className="h-6 w-6" />
                Administração
              </Link>
            )}
          </div>
          <Button variant="outline" className="mt-5 w-full" onClick={() => { setMoreOpen(false); logout(); }}>
            <LogOut className="mr-2 h-4 w-4" /> Sair
          </Button>
        </SheetContent>
      </Sheet>
    </div>
    </FarmContext.Provider>
  );
}
/**
 * Aviso de assinatura. Apenas UX: a autorização real é server-side e usa os
 * timestamps do servidor (`serverNow`), nunca o relógio do navegador.
 */
function SubscriptionBanner() {
  const { access } = useSubscription();
  const { eligible } = useFeedbackOffer();
  if (!access) return null;

  if (access.accessLevel !== "full") {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4">
        <p className="text-sm font-medium">
          Seu teste terminou. Os recursos premium estão bloqueados — seus dados continuam disponíveis.
        </p>
        <div className="flex flex-wrap gap-2">
          <FeedbackBonusButton />
          <Button size="sm" variant={eligible ? "outline" : "default"} asChild>
            <Link to="/configuracoes/assinatura">Ver assinatura</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Quem está no teste e ainda não respondeu o questionário vê o convite (pode responder a qualquer hora).
  if (access.isTrial && eligible) {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
        <p className="text-sm font-medium">
          Teste gratuito{access.trialDaysRemaining > 0 ? `: ${access.trialDaysRemaining === 1 ? "1 dia restante" : `${access.trialDaysRemaining} dias restantes`}` : ""}. Responda umas perguntas rápidas e ganhe +30 dias grátis.
        </p>
        <FeedbackBonusButton />
      </div>
    );
  }

  if (access.isTrial && access.trialDaysRemaining <= 3) {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 p-4">
        <p className="text-sm font-medium">
          Teste gratuito: {access.trialDaysRemaining === 1 ? "1 dia restante" : `${access.trialDaysRemaining} dias restantes`}.
        </p>
        <Button size="sm" variant="outline" asChild>
          <Link to="/configuracoes/assinatura">Ver assinatura</Link>
        </Button>
      </div>
    );
  }

  return null;
}
