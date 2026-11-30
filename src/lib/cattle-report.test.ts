import { describe, expect, it } from "vitest";
import type { CattleCost, CattleSale, Lot } from "./cattle";
import { buildCattleReport, periodRange } from "./cattle-report";

const mk = (id: string, entry: string, n: number, paid: number): Lot => ({ id, name: id, phase: "engorda", head_count: n, entry_date: entry, entry_avg_weight_kg: 300, purchase_amount: paid, status: "ativo", notes: null });
const lots = [mk("Velho", "2020-03-01", 10, 20000), mk("Recente", "2026-06-01", 10, 30000)];
const costs: CattleCost[] = [
  { id: "c1", lot_id: "Recente", category: "Alimentação", description: null, amount: 6000, date: "2026-07-01" },
  { id: "c2", lot_id: null, category: "Cercas", description: null, amount: 1000, date: "2026-07-03" },
  { id: "c3", lot_id: null, category: "Cercas", description: null, amount: 500, date: "2021-01-03" },
];
const sales: CattleSale[] = [
  { id: "s1", lot_id: "Velho", date: "2021-05-01", head_count: 10, arrobas: 150, amount: 30000 },
  { id: "s2", lot_id: "Recente", date: "2026-10-01", head_count: 5, arrobas: 80, amount: 24000 },
];

describe("periodRange", () => {
  it("tudo = sem filtro; 5 anos; ano; datas inválidas", () => {
    expect(periodRange("all", "2026-11-30")).toBeNull();
    expect(periodRange("5y", "2026-11-30")).toEqual({ from: "2021-11-30", to: "2026-11-30" });
    expect(periodRange("year", "2026-11-30")).toEqual({ from: "2026-01-01", to: "2026-11-30" });
    expect(periodRange("12m", "2024-02-29")).toEqual({ from: "2023-02-28", to: "2024-02-29" });
    expect(periodRange("custom", "2026-11-30", { from: "2026-05-01", to: "2026-01-01" })).toBeNull();
  });
});

describe("buildCattleReport", () => {
  it("tudo: dois lotes, totais, lucro por cabeça", () => {
    const r = buildCattleReport(lots, costs, sales, [], "2026-11-30", null);
    expect(r.rows.map((x) => x.lot.id)).toEqual(["Recente", "Velho"]);
    const rec = r.rows[0];
    expect(rec.s.invested).toBe(36000);
    expect(rec.status).toBe("aberto");
    expect(rec.profitPerHead).toBe(1200); // 24000 - 18000 = 6000 / 5 cab.
    const vel = r.rows[1];
    expect(vel.profitPerHead).toBe(1000);
    expect(vel.lastSaleDate).toBe("2021-05-01");
    expect(r.totals.result).toBe(16000);
    expect(r.totals.headsSold).toBe(15);
    expect(r.totals.paid).toBe(50000);
    expect(r.generalCosts).toBe(1500);
  });
  it("período: só o que comprou ou vendeu nele; custo geral só do período", () => {
    const r = buildCattleReport(lots, costs, sales, [], "2026-11-30", periodRange("year", "2026-11-30"));
    expect(r.rows.map((x) => x.lot.id)).toEqual(["Recente"]);
    expect(r.generalCosts).toBe(1000);
    const old = buildCattleReport(lots, costs, sales, [], "2026-11-30", { from: "2021-01-01", to: "2021-12-31" });
    expect(old.rows.map((x) => x.lot.id)).toEqual(["Velho"]);
    expect(old.generalCosts).toBe(500);
  });
  it("lote sem venda: resultado e lucro por cabeça em aberto", () => {
    const r = buildCattleReport([lots[1]], costs, [], [], "2026-11-30", null);
    expect(r.rows[0].profitPerHead).toBeNull();
    expect(r.totals.profitPerHead).toBeNull();
    expect(r.totals.result).toBe(0);
  });
});

import { buildLedger } from "./cattle-report";
describe("buildLedger", () => {
  it("junta compras, custos, vendas; saldo = entrou - saiu; filtra por período", () => {
    const all = buildLedger(lots, costs, sales, [], null);
    expect(all.entries.length).toBe(2 + 3 + 2);
    expect(all.out).toBe(20000 + 30000 + 6000 + 1000 + 500);
    expect(all.in).toBe(54000);
    expect(all.balance).toBe(54000 - 57500);
    expect(all.entries[0].date).toBe("2026-10-01");
    const y = buildLedger(lots, costs, sales, [], { from: "2026-01-01", to: "2026-12-31" });
    expect(y.out).toBe(30000 + 6000 + 1000);
    expect(y.in).toBe(24000);
  });
});

import { balanceText } from "./cattle-report";
describe("balanceText", () => {
  const f = (n: number) => `R$ ${n}`;
  it("descreve o saldo sem chamar de prejuízo", () => {
    expect(balanceText(-36800, f)).toBe("saíram R$ 36800 a mais do que entraram");
    expect(balanceText(100, f)).toBe("entraram R$ 100 a mais do que saíram");
    expect(balanceText(0, f)).toBe("entrou e saiu o mesmo valor");
  });
});
