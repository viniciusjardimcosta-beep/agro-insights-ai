import { describe, expect, it } from "vitest";
import { combineProperty } from "./property-overview";
import type { FarmSummary } from "./cattle";

const c = (p: Partial<FarmSummary>): FarmSummary => ({ activeHeads: 0, investedInActive: 0, soldAmount: 0, lotsResult: 0, openSalesResult: 0, generalCosts: 0, resultAfterGeneral: 0, ...p });
describe("combineProperty", () => {
  it("soma lavoura e pecuária já realizada; gado em estoque não entra", () => {
    const o = combineProperty(50000, c({ investedInActive: 80000, resultAfterGeneral: 14800 - 2000 }));
    expect(o.cattleResult).toBe(12800);
    expect(o.total).toBe(62800);
    expect(o.cattleInvestedInStock).toBe(80000);
  });
  it("lavoura sem receita: não conta como zero enganoso, total = pecuária", () => {
    const o = combineProperty(null, c({ resultAfterGeneral: -3000 }));
    expect(o.lavouraProfit).toBeNull();
    expect(o.total).toBe(-3000);
  });
});
