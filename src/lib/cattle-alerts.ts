// Alertas da pecuária (funções puras). Viram linhas em intelligence_alerts junto com os da lavoura.
import { lotLabel, summarizeLot, type CattleCost, type CattleLoss, type CattleSale, type Lot } from "@/lib/cattle";
import { lotGmd, type Weighing } from "@/lib/cattle-weight";
import type { PersistableAlert } from "@/lib/alerts-rules";

export const WEIGH_EVERY_DAYS = 60; // lote de recria/engorda sem pesar há mais que isso
export const GMD_LOW: Record<string, number> = { engorda: 0.5, recria: 0.3 }; // kg/dia, referência geral
export const LOSS_WARN_PCT = 3;
export const LOSS_HIGH_PCT = 5;

const pct = (n: number) => `${Math.round(n * 10) / 10}`.replace(".", ",");
const kg = (n: number) => `${Math.round(n * 100) / 100}`.replace(".", ",");

export function cattleAlerts(
  lots: Lot[], costs: CattleCost[], sales: CattleSale[], losses: CattleLoss[], weighings: Weighing[], todayIso: string,
): PersistableAlert[] {
  const out: PersistableAlert[] = [];
  const base = { action_label: "Abrir a pecuária", action_route: "/pecuaria", impact: null as string | null };
  for (const lot of lots) {
    const s = summarizeLot(lot, costs, sales, todayIso, losses);
    const mk = (kind: string, severity: PersistableAlert["severity"], title: string, message: string, metric: string | null) =>
      out.push({ alert_key: `pecuaria-${kind}:${lot.id}`, property_id: lot.property_id ?? null, severity, title, message, metric_name: title, metric_value: metric, ...base });

    // Perda: vale para qualquer lote que já teve baixas.
    if (lot.head_count > 0 && s.headsLost > 0) {
      const p = (s.headsLost / lot.head_count) * 100;
      if (p >= LOSS_WARN_PCT) {
        mk("perda", p >= LOSS_HIGH_PCT ? "high" : "medium", p >= LOSS_HIGH_PCT ? `Perda alta: ${lotLabel(lot.name)}` : `Perda acima do normal: ${lotLabel(lot.name)}`,
          `${s.headsLost} de ${lot.head_count} cabeças tiveram baixa (${pct(p)}%). O custo dessas cabeças passa para as que sobraram.`, `${pct(p)}%`);
      }
    }
    if (s.headsLeft <= 0) continue;
    if (lot.phase !== "recria" && lot.phase !== "engorda") continue;

    const g = lotGmd(lot, weighings, todayIso);
    // Sem pesagem: conta a partir da última pesagem ou, se nunca pesou, da entrada.
    const since = g ? g.daysSinceLast : Math.max(0, Math.round((Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${lot.entry_date}T00:00:00Z`)) / 86_400_000));
    if (since > WEIGH_EVERY_DAYS) {
      mk("pesagem", "medium", `Sem pesagem: ${lotLabel(lot.name)}`,
        g ? `A última pesagem foi há ${since} dias. Sem pesar, não dá para saber se o lote está ganhando peso.`
          : `Este lote entrou há ${since} dias e nunca foi pesado. Sem pesar, não dá para saber se está ganhando peso.`, `${since} dias`);
    }
    // GMD baixo: o mesmo número que aparece no cartão do lote. Vale o ganho dos últimos dias (mínimo 20 dias entre
    // pesagens) ou o ganho desde a entrada; se um dos dois está abaixo da referência, avisa dizendo qual.
    const limit = GMD_LOW[lot.phase];
    if (g && limit !== undefined) {
      const recentLow = g.recent !== null && g.recentDays >= 20 && g.recentDays !== g.totalDays && g.recent < limit;
      const totalLow = g.total !== null && g.totalDays >= 20 && g.total < limit;
      const rate = recentLow ? g.recent : totalLow ? g.total : null;
      if (rate !== null) {
        const dias = recentLow ? g.recentDays : g.totalDays;
        mk("gmd", rate < 0 ? "high" : "medium", `Ganho de peso baixo: ${lotLabel(lot.name)}`,
          `${recentLow ? `Nos últimos ${dias} dias` : `Em ${dias} dias, desde a entrada,`} o lote ganhou ${kg(rate)} kg por cabeça por dia, abaixo de ${kg(limit)} kg/dia, que é uma referência geral para ${lot.phase === "engorda" ? "engorda" : "recria"}. Vale olhar pasto, suplementação e sanidade.`,
          `${kg(rate)} kg/dia`);
      }
    }
  }
  return out;
}
