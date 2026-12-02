// Pesagens e ganho de peso por dia (GMD). Funções puras.
import { daysBetween, type Lot } from "@/lib/cattle";

export type Weighing = { id: string; lot_id: string; date: string; avg_weight_kg: number | string; notes?: string | null };

export type WeightPoint = { date: string; kg: number; source: "entrada" | "pesagem" };

const r1 = (n: number) => Math.round(n * 10) / 10;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Peso médio ao longo do tempo: entrada (se informada) + pesagens, em ordem de data. */
export function weightSeries(lot: Lot, weighings: Weighing[]): WeightPoint[] {
  const pts: WeightPoint[] = [];
  if (lot.entry_avg_weight_kg && Number(lot.entry_avg_weight_kg) > 0) pts.push({ date: lot.entry_date, kg: Number(lot.entry_avg_weight_kg), source: "entrada" });
  for (const w of weighings.filter((x) => x.lot_id === lot.id)) pts.push({ date: w.date, kg: Number(w.avg_weight_kg), source: "pesagem" });
  return pts.sort((a, b) => (a.date === b.date ? (a.source === "entrada" ? -1 : 1) : a.date < b.date ? -1 : 1));
}

export type Gmd = {
  lastKg: number; lastDate: string; daysSinceLast: number;
  /** ganho por dia entre a entrada (ou a 1ª pesagem) e a última pesagem; null se não há 2 pontos em dias diferentes */
  total: number | null; totalDays: number;
  /** ganho por dia entre as duas últimas pesagens: mostra se o lote está acelerando ou freando */
  recent: number | null; recentDays: number;
  gainKg: number | null;
};

export function lotGmd(lot: Lot, weighings: Weighing[], todayIso: string): Gmd | null {
  const pts = weightSeries(lot, weighings);
  if (pts.length === 0) return null;
  const last = pts[pts.length - 1];
  const first = pts[0];
  const prev = pts.length >= 2 ? pts[pts.length - 2] : null;
  const rate = (a: WeightPoint, b: WeightPoint) => {
    const d = daysBetween(a.date, b.date);
    return d > 0 ? { v: r3((b.kg - a.kg) / d), d } : null;
  };
  const t = pts.length >= 2 ? rate(first, last) : null;
  const rc = prev ? rate(prev, last) : null;
  return {
    lastKg: r1(last.kg), lastDate: last.date, daysSinceLast: daysBetween(last.date, todayIso),
    total: t?.v ?? null, totalDays: t?.d ?? 0, recent: rc?.v ?? null, recentDays: rc?.d ?? 0,
    gainKg: t ? r1(last.kg - first.kg) : null,
  };
}

/** Arrobas (peso vivo ÷ 15) só como referência; o rendimento de carcaça depende do frigorífico. */
export const kgToArrobaVivo = (kg: number) => r1(kg / 15);
