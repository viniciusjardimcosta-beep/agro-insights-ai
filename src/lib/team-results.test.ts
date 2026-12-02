import { describe, expect, it } from "vitest";
import { buildTeamResults } from "./team-results";

const base = {
  fields: [
    { id: "f1", name: "Talhão 1", area: 100, crop: "soja", estimated_yield: 60, real_yield: null },
    { id: "f2", name: "Talhão 2", area: 50, crop: "milho", estimated_yield: null, real_yield: null },
  ],
  costs: [
    { field_id: "f1", category: "Sementes", amount: 100000 },
    { field_id: "f2", category: "Diesel", amount: 5000 },
  ],
  prices: [{ crop: "soja", price_per_bag: 130, date: "2026-10-01" }],
  cropSales: [{ field_id: "f1", bags: 1000, amount: 130000 }],
  lots: [{ id: "L1", name: "Lote 1", phase: "engorda", head_count: 10, entry_date: "2026-06-01", entry_avg_weight_kg: 300, purchase_amount: 30000, status: "ativo", notes: null }],
  cattleCosts: [
    { id: "c1", lot_id: "L1", category: "Alimentação", description: null, amount: 5000, date: "2026-07-01" },
    { id: "c2", lot_id: null, category: "Sanidade", description: null, amount: 1000, date: "2026-07-02" },
  ],
  cattleSales: [{ id: "s1", lot_id: "L1", date: "2026-09-01", head_count: 10, arrobas: 300, amount: 60000 }],
  cattleLosses: [],
  todayIso: "2026-12-01",
};

describe("buildTeamResults", () => {
  const r = buildTeamResults(base as never);
  it("soma custos, vendas e caixa", () => {
    expect(r.totals.cropCost).toBe(105000);
    expect(r.totals.cropSold).toBe(130000);
    expect(r.totals.cattleSpent).toBe(36000);
    expect(r.totals.cattleSold).toBe(60000);
    expect(r.totals.cashResult).toBe(130000 + 60000 - 105000 - 36000);
  });
  it("talhão com preço e produtividade tem previsão; sem preço fica de fora", () => {
    const f1 = r.fields.find((f) => f.id === "f1")!;
    const f2 = r.fields.find((f) => f.id === "f2")!;
    expect(f1.counted).toBe(true);
    expect(f1.revenue).toBe(100 * 60 * 130);
    expect(f1.profit).toBe(100 * 60 * 130 - 100000);
    expect(f1.soldBags).toBe(1000);
    expect(f2.counted).toBe(false);
    expect(r.totals.missingPriceCrops).toEqual(["milho"]);
  });
  it("lote vendido inteiro fecha com resultado", () => {
    const l = r.lots[0];
    expect(l.headsLeft).toBe(0);
    expect(l.invested).toBe(35000);
    expect(l.result).toBe(25000);
    expect(r.generalCattleCosts).toBe(1000);
  });
  it("sem dados não quebra", () => {
    const e = buildTeamResults({ ...base, fields: [], costs: [], prices: [], cropSales: [], lots: [], cattleCosts: [], cattleSales: [] } as never);
    expect(e.totals.cashResult).toBe(0);
    expect(e.fields).toEqual([]);
  });
});
