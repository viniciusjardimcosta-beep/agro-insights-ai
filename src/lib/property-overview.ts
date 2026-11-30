// Resultado da propriedade: lavoura + pecuária juntas, só com o que já é dinheiro realizado.
import type { FarmSummary } from "./cattle";

const cents = (n: number) => Math.round(n * 100) / 100;

export type PropertyOverview = {
  lavouraProfit: number | null; // null = sem receita calculável ainda
  cattleResult: number; // vendas já feitas - parte do investido nelas - custos gerais da pecuária
  total: number;
  /** o que ainda está na fazenda (gado) e não entra no resultado: aparece como nota, nunca como prejuízo */
  cattleInvestedInStock: number;
};

export function combineProperty(lavouraProfit: number | null, cattle: FarmSummary): PropertyOverview {
  const cattleResult = cents(cattle.resultAfterGeneral);
  return {
    lavouraProfit: lavouraProfit === null ? null : cents(lavouraProfit),
    cattleResult,
    total: cents((lavouraProfit ?? 0) + cattleResult),
    cattleInvestedInStock: cents(cattle.investedInActive),
  };
}
