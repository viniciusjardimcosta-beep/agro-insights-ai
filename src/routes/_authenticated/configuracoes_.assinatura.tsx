import { createFileRoute } from "@tanstack/react-router";
import { CalendarClock, CreditCard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSubscription } from "@/hooks/use-subscription";
import { BillingActions } from "@/components/billing-actions";
import { PREMIUM_FEATURES, SUBSCRIPTION_STATUS, TRIAL_DAYS } from "@/lib/entitlements";

export const Route = createFileRoute("/_authenticated/configuracoes_/assinatura")({
  head: () => ({
    meta: [
      { title: "Assinatura e teste gratuito — AgroIntel AI" },
      {
        name: "description",
        content:
          "Acompanhe o status da sua assinatura AgroIntel AI, os dias restantes do teste gratuito e os recursos incluídos.",
      },
      { property: "og:title", content: "Assinatura e teste gratuito — AgroIntel AI" },
      { property: "og:description", content: "Status da assinatura e do teste gratuito do AgroIntel AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SubscriptionPage,
});

const FEATURE_LABELS: Record<string, string> = {
  diagnostic: "Diagnóstico por IA",
  ai_consultant: "Consultor IA",
  intelligence: "Central de Inteligência",
  simulator: "Simulador de Cenários",
  alerts: "Alertas inteligentes",
  executive_report: "Relatório Executivo em PDF",
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }) : "—";

function SubscriptionPage() {
  const { access, isLoading } = useSubscription();

  const title = (() => {
    if (!access) return "Assinatura";
    if (access.planCode === "admin") return "Conta de administração";
    if (access.planCode === "partner") return "Conta parceira";
    if (access.isTrial) return "Teste gratuito";
    if (access.effectiveStatus === SUBSCRIPTION_STATUS.ACTIVE) return access.cancelAtPeriodEnd ? "Cancelamento agendado" : "Plano ativo";
    if (access.status === SUBSCRIPTION_STATUS.CANCELED) return access.accessLevel === "full" ? "Cancelamento agendado" : "Assinatura encerrada";
    if (access.status === SUBSCRIPTION_STATUS.PAST_DUE) return "Pagamento pendente";
    return "Seu teste terminou";
  })();

  const badge = (() => {
    if (!access) return null;
    if (access.planCode === "admin" || access.planCode === "partner") return <Badge>Acesso total</Badge>;
    if (access.isTrial) return <Badge>Em teste</Badge>;
    if (access.accessLevel === "full") return <Badge>Ativo</Badge>;
    return <Badge variant="destructive">Sem acesso premium</Badge>;
  })();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Assinatura</h1>
        <p className="text-muted-foreground">
          Acompanhe seu acesso ao AgroIntel AI e escolha seu plano.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-primary" /> {title}
            </CardTitle>
            {badge}
          </div>
          <CardDescription>
            {isLoading
              ? "Carregando seu status…"
              : access?.isTrial
                ? `Teste gratuito de ${TRIAL_DAYS} dias com todos os recursos do plano Pro.`
                : access?.accessLevel === "full"
                  ? "Todos os recursos estão liberados."
                  : "Os recursos premium estão bloqueados até a contratação de um plano."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {access?.isTrial && (
            <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-4">
              <CalendarClock className="h-5 w-5 text-primary" />
              <div>
                <p className="font-semibold">
                  Teste gratuito —{" "}
                  {access.trialDaysRemaining === 1
                    ? "1 dia restante"
                    : `${access.trialDaysRemaining} dias restantes`}
                </p>
                <p className="text-sm text-muted-foreground">
                  Encerra em {fmtDate(access.trialEndsAt)}.
                </p>
              </div>
            </div>
          )}

          {access && !access.isTrial && access.planCode !== "admin" && access.planCode !== "partner" && access.accessLevel === "full" && (
            <p className="text-sm text-muted-foreground">
              {access.cancelAtPeriodEnd
                ? `Acesso garantido até ${fmtDate(access.currentPeriodEndsAt)}. Nenhuma nova cobrança será feita.`
                : `Próxima renovação em ${fmtDate(access.currentPeriodEndsAt)}.`}
            </p>
          )}

          {access && access.accessLevel !== "full" && (
            <p className="text-sm text-muted-foreground">
              Seu acesso premium terminou em {fmtDate(access.trialEndsAt ?? access.currentPeriodEndsAt)}. Você
              continua com acesso ao cadastro da fazenda, às configurações, à exportação e à exclusão dos seus dados.
            </p>
          )}

          {access?.planCode !== "admin" && access?.planCode !== "partner" && <BillingActions />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recursos do plano</CardTitle>
          <CardDescription>Incluídos no teste gratuito e no plano Pro.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            {PREMIUM_FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-2 text-sm">
                <span
                  className={`h-2 w-2 rounded-full ${
                    access?.accessLevel === "full" ? "bg-primary" : "bg-muted-foreground/40"
                  }`}
                />
                {FEATURE_LABELS[f] ?? f}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
