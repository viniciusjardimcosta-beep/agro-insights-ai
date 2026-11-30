import { useEffect, useRef, useState } from "react";
import { FileDown, Loader2, Lock } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSubscription } from "@/hooks/use-subscription";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getFarmSnapshot } from "@/lib/data.functions";
import { latestDiagnostic } from "@/lib/diagnostics.functions";
import { listScenarios, type SimulatedScenarioRow } from "@/lib/scenarios.functions";
import { generateExecutiveReport } from "@/lib/report";
import { getMySubscription } from "@/lib/subscription.functions";
import { FEATURES } from "@/lib/entitlements";
import { assertEntitlement } from "@/lib/premium-guard";
import { useFarm } from "@/lib/farm-selection";
import { snapshotOfFarm } from "@/lib/farms";
import { aggregateFarm, type CostRow, type FieldRow, type PriceRow } from "@/lib/calc";
import { diagnosticFreshness } from "@/lib/diagnostic-freshness";
import { logClientAuditEvent } from "@/lib/audit.functions";
import { captureError } from "@/lib/monitoring";
import { ERROR_CODES, toUserMessage } from "@/lib/errors";

type Props = {
  size?: "sm" | "default" | "lg";
  variant?: "default" | "outline" | "secondary";
  className?: string;
};

export function ExecutiveReportButton({ size = "default", variant = "outline", className }: Props) {
  const qc = useQueryClient();
  const farmSel = useFarm();
  const navigate = useNavigate();
  const { access: myAccess, can } = useSubscription();
  const locked = !!myAccess && !can(FEATURES.EXECUTIVE_REPORT);
  const getSnapshot = useServerFn(getFarmSnapshot);
  const getLatest = useServerFn(latestDiagnostic);
  const getScenarios = useServerFn(listScenarios);
  const getSubscription = useServerFn(getMySubscription);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function showBlocked(message: string) {
    toast.error(message, {
      duration: 12000,
      action: { label: "Ver assinatura", onClick: () => void navigate({ to: "/configuracoes/assinatura" }) },
    });
  }

  async function run() {
    if (busy) return;
    if (locked) {
      showBlocked("Seu plano não inclui o Relatório Executivo. Escolha um plano para baixar o relatório.");
      return;
    }
    setBusy(true);
    const correlationId = crypto.randomUUID();
    const startedAt = Date.now();
    try {
      // Entitlement primeiro: estado vindo do servidor, no momento do clique.
      const access = await getSubscription();
      assertEntitlement(access, FEATURES.EXECUTIVE_REPORT);

      // Prefer cached data — avoid duplicate queries.
      const [snapshot, latest, scenarios, { data: userData }] = await Promise.all([
        qc.ensureQueryData({ queryKey: ["farm-snapshot"], queryFn: () => getSnapshot() }),
        qc.ensureQueryData({ queryKey: ["latest-diagnostic"], queryFn: () => getLatest() }),
        qc.ensureQueryData({ queryKey: ["scenarios"], queryFn: () => getScenarios() }),
        supabase.auth.getUser(),
      ]);

      type Snap = {
        properties: { id?: string; name?: string; city?: string; state?: string; total_area?: number }[];
        fields: FieldRow[];
        costs: CostRow[];
        prices: PriceRow[];
      };
      // Só a fazenda escolhida no topo (ou todas, quando "Todas as fazendas").
      const snap = snapshotOfFarm(snapshot as unknown as Snap & { fields: (FieldRow & { property_id?: string | null })[] }, farmSel.selected?.id ?? null) as Snap;
      // Só cenários da MESMA fazenda do PDF (ou do conjunto, no PDF de "Todas"); nada de comparar uma fazenda com todas.
      const props = (snapshot as unknown as Snap).properties ?? [];
      const targetFarmId = farmSel.selected?.id ?? (props.length === 1 ? (props[0].id ?? null) : null);
      const allScenarios = (scenarios as SimulatedScenarioRow[]) ?? [];
      const scopedScenarios = allScenarios.filter((s) =>
        targetFarmId ? s.property_id === targetFarmId || (s.property_id == null && props.length === 1) : s.property_id == null,
      );
      const allFarms = !farmSel.selected && (snap.properties?.length ?? 0) > 1;

      if (!snap.fields || snap.fields.length === 0) {
        toast.error("Cadastre talhões, custos e preços antes de gerar o relatório.");
        return;
      }

      // Aviso (não bloqueia): diagnóstico gerado antes das últimas alterações nos dados.
      const latestRow = latest as { report?: { finance?: unknown } } | null;
      if (latestRow?.report?.finance) {
        const all = snapshot as unknown as Snap;
        const live = aggregateFarm(all.fields, all.costs, all.prices);
        if (diagnosticFreshness(latestRow.report.finance as never, live).stale) {
          toast.warning("Diagnóstico desatualizado", {
            description:
              "Seus dados mudaram depois do último diagnóstico. O relatório traz um aviso; gere um novo diagnóstico para números consistentes.",
          });
        }
      }

      // Producer identity comes from the profile name only — never the e-mail.
      let producerName: string | null = null;
      const uid = userData?.user?.id;
      if (uid) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("name")
          .eq("id", uid)
          .maybeSingle();
        producerName = (profile?.name ?? "").trim() || null;
      }

      generateExecutiveReport({
        properties: snap.properties ?? [],
        fields: snap.fields ?? [],
        costs: snap.costs ?? [],
        prices: snap.prices ?? [],
        latestDiagnostic: (latest as never) ?? null,
        scenarios: scopedScenarios,
        scenariosOtherScope: allScenarios.length - scopedScenarios.length,
        producerName,
        allFarms,
        scopedFarmName: farmSel.selected && (snapshot as { properties?: unknown[] }).properties && ((snapshot as { properties: unknown[] }).properties.length > 1) ? farmSel.selected.name : null,
        access,
      });
      void logClientAuditEvent({
        data: {
          eventType: "executive_report_generated",
          source: "relatorio",
          correlationId,
          metadata: { duration_ms: Date.now() - startedAt },
        },
      }).catch(() => {});
      toast.success("Relatório gerado!");
    } catch (e) {
      captureError(e, {
        errorCode: ERROR_CODES.REPORT_FAILED,
        route: "/relatorios",
        correlationId,
        source: "relatorio",
      });
      void logClientAuditEvent({
        data: {
          eventType: "executive_report_failed",
          status: "failure",
          source: "relatorio",
          correlationId,
          metadata: { error_code: ERROR_CODES.REPORT_FAILED, duration_ms: Date.now() - startedAt },
        },
      }).catch(() => {});
      const msg = toUserMessage(e);
      if ((e as { status?: number })?.status === 402) showBlocked(msg);
      else toast.error("Erro ao gerar relatório", { description: msg });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <Button onClick={run} disabled={busy} size={size} variant={variant} className={className}>
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : locked ? <Lock className="mr-2 h-4 w-4" /> : <FileDown className="mr-2 h-4 w-4" />}
      {busy ? "Gerando..." : "Gerar Relatório Executivo"}
    </Button>
  );
}