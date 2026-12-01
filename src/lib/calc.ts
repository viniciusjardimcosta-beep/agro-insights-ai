export type FieldRow = {
  id: string;
  name: string;
  area: number;
  crop: string;
  estimated_yield: number | null;
  real_yield: number | null;
  /** só o Simulador usa: preço próprio deste talhão (sobrepõe o preço da cultura) */
  price_override?: number | null;
};

export type CostRow = {
  field_id: string;
  category: string;
  amount: number;
};

export type PriceRow = {
  crop: string;
  price_per_bag: number;
  date: string;
  created_at?: string | null;
};

export function latestPriceByCrop(prices: PriceRow[]): Record<string, number> {
  // Mais recente primeiro. Empate de data: o registro criado por último vence
  // (resultado determinístico, independente da ordem em que o banco devolve).
  const sorted = [...prices].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const ca = a.created_at ?? "";
    const cb = b.created_at ?? "";
    if (ca !== cb) return ca < cb ? 1 : -1;
    return 0;
  });
  const out: Record<string, number> = {};
  for (const p of sorted) if (!(p.crop in out)) out[p.crop] = Number(p.price_per_bag);
  return out;
}

/** Culturas com talhão cadastrado mas sem nenhum preço (receita fica R$ 0). */
export function cropsMissingPrice(
  fields: Pick<FieldRow, "crop">[],
  priceByCrop: Record<string, number>,
): string[] {
  return [...new Set(fields.map((f) => f.crop))].filter((c) => !(c in priceByCrop));
}

/** Preço mínimo da saca para não ter prejuízo: custo total ÷ (área × produtividade). 0 se faltar custo, área ou produtividade. */
export function minPricePerBag(totalCost: number, area: number, yieldBag: number): number {
  const sacas = area * yieldBag;
  return totalCost > 0 && sacas > 0 ? totalCost / sacas : 0;
}

export function fieldMetrics(
  field: FieldRow,
  costs: CostRow[],
  priceByCrop: Record<string, number>,
) {
  const area = Number(field.area || 0);
  const yieldBag = Number(field.real_yield ?? field.estimated_yield ?? 0);
  const price = field.price_override ?? priceByCrop[field.crop] ?? 0;
  const totalCost = costs
    .filter((c) => c.field_id === field.id)
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const revenue = area * yieldBag * price;
  const profit = revenue - totalCost;
  const costPerHa = area > 0 ? totalCost / area : 0;
  const profitPerHa = area > 0 ? profit / area : 0;
  const breakevenBagPerHa = price > 0 ? costPerHa / price : 0;
  const minPrice = minPricePerBag(totalCost, area, yieldBag);
  return { area, yieldBag, price, totalCost, revenue, profit, costPerHa, profitPerHa, breakevenBagPerHa, minPrice };
}

/**
 * Custo médio por hectare da fazenda, PONDERADO PELA ÁREA:
 * soma dos custos ÷ soma das áreas (só talhões com área > 0).
 * Usado como referência no alerta e na nota ("custo/ha acima da média").
 * A média simples dos talhões trata um talhão pequeno igual a um grande.
 */
export function weightedCostPerHa(
  perField: { area: number; totalCost: number }[],
): number {
  const withArea = perField.filter((f) => f.area > 0);
  const area = withArea.reduce((s, f) => s + f.area, 0);
  if (area <= 0) return 0;
  return withArea.reduce((s, f) => s + f.totalCost, 0) / area;
}

/** Talhão com receita calculável = tem preço E produtividade. Os outros ficam fora de receita, custo, lucro e área. */
export function hasRevenueFields(f: { price: number; yieldBag: number }): boolean {
  return f.price > 0 && f.yieldBag > 0;
}

export function aggregateFarm(
  fields: FieldRow[],
  costs: CostRow[],
  prices: PriceRow[],
) {
  const priceByCrop = latestPriceByCrop(prices);
  const perField = fields.map((f) => ({ field: f, ...fieldMetrics(f, costs, priceByCrop) }));
  // Os totais valem só para os talhões com receita calculável (mesma regra da nota). Os demais aparecem à parte.
  const counted = perField.filter(hasRevenueFields);
  const excluded = perField.filter((x) => !hasRevenueFields(x));
  const totalArea = counted.reduce((s, x) => s + x.area, 0);
  const totalCost = counted.reduce((s, x) => s + x.totalCost, 0);
  const totalRevenue = counted.reduce((s, x) => s + x.revenue, 0);
  const totalProfit = totalRevenue - totalCost;
  return {
    totalArea,
    totalCost,
    totalRevenue,
    totalProfit,
    costPerHa: totalArea > 0 ? totalCost / totalArea : 0,
    profitPerHa: totalArea > 0 ? totalProfit / totalArea : 0,
    perField,
    priceByCrop,
    /** true se pelo menos um talhão tem receita calculável */
    hasRevenue: counted.length > 0,
    excluded,
    excludedCost: excluded.reduce((s, x) => s + x.totalCost, 0),
    excludedArea: excluded.reduce((s, x) => s + x.area, 0),
    /** custo e área de TODOS os talhões (inclusive os fora do cálculo) */
    allCost: perField.reduce((s, x) => s + x.totalCost, 0),
    allArea: perField.reduce((s, x) => s + x.area, 0),
    /** custo mostrado no resumo: o dos talhões contados; se nenhum tem receita, o custo de todos */
    /** impressão digital dos talhões, preços e produtividades: muda quando qualquer um deles muda */
    signature: perField.map((x) => `${x.field.id}:${x.field.crop}:${x.area}:${x.price}:${x.yieldBag}`).sort().join("|"),
    costShown: counted.length > 0 ? totalCost : perField.reduce((s, x) => s + x.totalCost, 0),
  };
}

/** "Talhão 1 (sem produtividade)" — por que o talhão ficou fora do cálculo. */
export function excludedReason(f: { price: number; yieldBag: number }): string {
  return f.price > 0 ? "sem produtividade" : f.yieldBag > 0 ? "sem preço" : "sem preço e sem produtividade";
}

export const CROPS = ["soja", "milho", "trigo", "arroz", "outra"] as const;
export const COST_CATEGORIES = [
  "Sementes",
  "Fertilizantes",
  "Defensivos",
  "Diesel",
  "Arrendamento",
  "Mão de obra",
  "Máquinas",
  "Sanidade",
  "Alimentação",
  "Cercas e infraestrutura",
  "Serviços contratados",
  "Impostos e taxas",
  "Outros",
] as const;

export const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });