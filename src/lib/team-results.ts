// Resultados para quem só lê (ex.: Contador). Funções puras: recebem as linhas que o banco liberou
// para a pessoa (já filtradas pela fazenda dela) e devolvem os números da tela.
import { aggregateFarm, cropsMissingPrice, type CostRow, type FieldRow, type PriceRow } from "@/lib/calc";
import { summarizeLot, type CattleCost, type CattleLoss, type CattleSale, type Lot } from "@/lib/cattle";

export type ResultsInput = {
  fields: (FieldRow & { property_id?: string | null })[];
  costs: (CostRow & { category: string })[];
  prices: PriceRow[];
  cropSales: { field_id: string; bags: number | string; amount: number | string }[];
  lots: Lot[];
  cattleCosts: CattleCost[];
  cattleSales: CattleSale[];
  cattleLosses: CattleLoss[];
  todayIso: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

export function buildTeamResults(i: ResultsInput) {
  const farm = aggregateFarm(i.fields, i.costs, i.prices);
  const fields = farm.perField.map((x) => {
    const sold = i.cropSales.filter((s) => s.field_id === x.field.id);
    const soldAmount = sum(sold.map((s) => Number(s.amount)));
    const soldBags = sum(sold.map((s) => Number(s.bags)));
    return {
      id: x.field.id, name: x.field.name, crop: x.field.crop, area: x.area,
      totalCost: round2(x.totalCost), revenue: round2(x.revenue), profit: round2(x.profit),
      counted: x.price > 0 && x.yieldBag > 0, soldAmount, soldBags,
    };
  });
  const lots = i.lots.map((lot) => {
    const s = summarizeLot(lot, i.cattleCosts, i.cattleSales, i.todayIso, i.cattleLosses);
    return { id: lot.id, name: lot.name, headsLeft: s.headsLeft, headsSold: s.headsSold, invested: s.invested, soldAmount: s.soldAmount, result: s.result };
  });
  const generalCattleCosts = sum(i.cattleCosts.filter((c) => c.lot_id === null).map((c) => Number(c.amount)));
  const cropCost = sum(i.costs.map((c) => Number(c.amount)));
  const cropSold = sum(i.cropSales.map((s) => Number(s.amount)));
  const cattleSold = sum(i.cattleSales.map((s) => Number(s.amount)));
  const cattleSpent = sum([...i.lots.map((l) => Number(l.purchase_amount)), ...i.cattleCosts.map((c) => Number(c.amount))]);
  return {
    fields, lots, generalCattleCosts,
    totals: {
      cropCost, cropSold, cattleSpent, cattleSold,
      /** o que já foi vendido menos tudo que já foi gasto (dinheiro, sem projeção) */
      cashResult: round2(cropSold + cattleSold - cropCost - cattleSpent),
      expectedCropProfit: round2(farm.totalProfit),
      missingPriceCrops: cropsMissingPrice(i.fields, farm.priceByCrop),
    },
  };
}
