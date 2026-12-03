import { describe, expect, it } from "vitest";
import { aggregateFarm } from "./calc";
import { computeScoreBreakdown } from "./score";

const field = (id: string, crop: string, area: number, extra: Record<string, unknown> = {}) => ({ id, name: id, crop, area, estimated_yield: 60, property_id: "p", ...extra });

describe("nota de saúde financeira", () => {
  it("talhão sem preço não é punido várias vezes pela mesma falta", () => {
    const fields = [field("Milho", "Milho", 100), field("Soja", "Soja", 60)];
    const costs = [{ field_id: "Milho", amount: 5000, category: "Diesel" }, { field_id: "Soja", amount: 100, category: "Diesel" }];
    const prices = [{ crop: "Milho", price_per_bag: 60, date: "2026-01-01", created_at: "2026-01-01" }];
    const farm = aggregateFarm(fields as never, costs as never, prices as never);
    const { score, breakdown } = computeScoreBreakdown(farm);
    const labels = breakdown.map((b) => b.label).join(" | ");
    expect(labels.includes("Falta de preço cadastrado (Soja)")).toBe(true);
    expect(labels.includes("Talhões com lucro negativo")).toBe(false);
    expect(labels.includes("Diferença de rentabilidade")).toBe(false);
    expect(score > 50).toBe(true);
  });
});

describe("nota: uma regra por talhão (Etapa 17)", () => {
  const prices = [
    { crop: "Milho", price_per_bag: 60, date: "2026-01-01", created_at: "2026-01-01" },
    { crop: "Trigo", price_per_bag: 100, date: "2026-01-01", created_at: "2026-01-01" },
  ];
  const build = () => {
    const fields = [
      field("M1", "Milho", 100),
      field("Tr", "Trigo", 100),
      field("T4", "Trigo", 10, { estimated_yield: 20 }),
      field("Sj", "Soja", 50),
    ];
    const costs = [
      { field_id: "M1", amount: 2000, category: "Diesel" },
      { field_id: "Tr", amount: 3000, category: "Diesel" },
      { field_id: "T4", amount: 90000, category: "Diesel" },
      { field_id: "Sj", amount: 500, category: "Diesel" },
    ];
    return aggregateFarm(fields as never, costs as never, prices as never);
  };

  it("talhão em prejuízo perde pontos só por lucro negativo; o resto vira observação", () => {
    const { breakdown } = computeScoreBreakdown(build());
    const neg = breakdown.filter((b) => b.label.startsWith("Talhões com lucro negativo"));
    expect(neg.length).toBe(1);
    expect(neg[0].points).toBe(-25);
    const penaltyLabels = breakdown.filter((b) => b.points < 0).map((b) => b.label).join(" | ");
    expect(penaltyLabels.includes("Custo/ha")).toBe(false);
    expect(penaltyLabels.includes("Ponto de equilíbrio")).toBe(false);
    expect(breakdown.some((b) => b.points === 0 && b.label.startsWith("Observação"))).toBe(true);
  });

  it("mostra talhões sem preço fora do cálculo, sem linha de piso", () => {
    const { breakdown } = computeScoreBreakdown(build());
    expect(breakdown.some((b) => b.label.startsWith("Talhões sem preço ou produtividade não entraram no cálculo: Sj"))).toBe(true);
    expect(breakdown.some((b) => b.label.startsWith("Ajuste para"))).toBe(false);
  });

  it("margem alta não fica abaixo de uma fazenda com margem negativa", () => {
    const good = computeScoreBreakdown(build()).score;
    const badFields = [field("A", "Milho", 100)];
    const badCosts = [{ field_id: "A", amount: 900000, category: "Diesel" }];
    const bad = computeScoreBreakdown(
      aggregateFarm(badFields as never, badCosts as never, prices as never),
    ).score;
    expect(good > bad).toBe(true);
  });

  it("dependência só vale com 2+ culturas lucrativas", () => {
    const fields = [field("M1", "Milho", 100), field("Tr", "Trigo", 10, { estimated_yield: 20 })];
    const costs = [
      { field_id: "M1", amount: 2000, category: "Diesel" },
      { field_id: "Tr", amount: 90000, category: "Diesel" },
    ];
    const { breakdown } = computeScoreBreakdown(
      aggregateFarm(fields as never, costs as never, prices as never),
    );
    expect(breakdown.some((b) => b.label.startsWith("Dependência da cultura"))).toBe(false);
  });
});

describe("fazenda sem nenhum preço", () => {
  it("não fica 'excelente': dados insuficientes", () => {
    const fields = [field("T1", "Soja", 100)];
    const costs = [{ field_id: "T1", amount: 2000, category: "Diesel" }];
    const r = computeScoreBreakdown(aggregateFarm(fields as never, costs as never, [] as never));
    expect(r.score < 50).toBe(true);
    expect(r.reason.startsWith("Dados insuficientes")).toBe(true);
  });
});

describe("talhão com preço mas sem produtividade", () => {
  it("não vira prejuízo: fica fora das contas e pede a produtividade", () => {
    const prices = [{ crop: "Soja", price_per_bag: 160, date: "2026-01-01", created_at: "2026-01-01" }];
    const fields = [field("T1", "Soja", 100, { estimated_yield: 0 })];
    const costs = [{ field_id: "T1", amount: 2000, category: "Diesel" }];
    const r = computeScoreBreakdown(aggregateFarm(fields as never, costs as never, prices as never));
    expect(r.breakdown.some((b) => b.label.startsWith("Talhões com lucro negativo"))).toBe(false);
    expect(r.breakdown.some((b) => b.label.startsWith("Falta de produtividade"))).toBe(false);
    expect(r.breakdown.some((b) => b.label.startsWith("Ponto de equilíbrio confortável"))).toBe(false);
    expect(r.reason.startsWith("Dados insuficientes")).toBe(true);
  });
});

describe("um talhão lucrativo + um sem produtividade", () => {
  const prices = [{ crop: "Soja", price_per_bag: 160, date: "2026-01-01", created_at: "2026-01-01" }];
  const fields = [field("T1", "Soja", 100), field("T2", "Soja", 50, { estimated_yield: 0 })];
  const costs = [{ field_id: "T1", amount: 2000, category: "Diesel" }, { field_id: "T2", amount: 1000, category: "Diesel" }];
  const r = computeScoreBreakdown(aggregateFarm(fields as never, costs as never, prices as never));
  it("ganha o bônus 'todos lucrativos' (vale só para quem tem receita calculável)", () => {
    expect(r.breakdown.some((b) => b.label.startsWith("Todos os talhões lucrativos"))).toBe(true);
  });
  it("o sem produtividade leva só a penalidade de produtividade, não a de custo", () => {
    expect(r.breakdown.some((b) => b.label.startsWith("Falta de produtividade"))).toBe(true);
    expect(r.breakdown.some((b) => b.label.startsWith("Falta de custo"))).toBe(false);
  });
});

describe("ponto de equilíbrio: faixas sem sobreposição", () => {
  const prices = [{ crop: "Soja", price_per_bag: 100, date: "2026-01-01", created_at: "2026-01-01" }];
  const run = (costTotal: number) => {
    const fields = [field("T1", "Soja", 100, { estimated_yield: 60 })];
    const costs = [{ field_id: "T1", amount: costTotal, category: "Diesel" }];
    return computeScoreBreakdown(aggregateFarm(fields as never, costs as never, prices as never)).breakdown.map((b) => b.label);
  };
  it("57% da produtividade: penaliza e NÃO dá o bônus de confortável", () => {
    const l = run(342000); // 34,2 sc/ha de equilíbrio sobre 60 = 57%
    expect(l.some((x) => x.startsWith("Ponto de equilíbrio 50% a 65%"))).toBe(true);
    expect(l.some((x) => x.startsWith("Ponto de equilíbrio confortável"))).toBe(false);
  });
  it("40% da produtividade: bônus de confortável e nenhuma penalidade", () => {
    const l = run(240000); // 24 sc/ha = 40%
    expect(l.some((x) => x.startsWith("Ponto de equilíbrio confortável"))).toBe(true);
    expect(l.some((x) => x.startsWith("Ponto de equilíbrio 50%"))).toBe(false);
  });
});

describe("ponto de equilíbrio por cultura com preço por talhão (Etapa 53)", () => {
  it("usa o preço médio efetivo, não o de um talhão só", async () => {
    const { computeMetrics } = await import("./score");
    const fields = [
      field("A", "Milho", 40, { estimated_yield: 100, price_override: 70 }),
      field("B", "Milho", 40, { estimated_yield: 100, price_override: 50 }),
    ];
    const costs = [{ field_id: "A", amount: 120000, category: "x" }, { field_id: "B", amount: 120000, category: "x" }];
    const prices = [{ crop: "Milho", price_per_bag: 60, date: "2026-01-01", created_at: "2026-01-01" }];
    const farm = aggregateFarm(fields as never, costs as never, prices as never);
    const m = computeMetrics(farm);
    // receita = 40*100*70 + 40*100*50 = 480000; sacas = 8000 → preço médio 60; custo/ha 3000 → 50 sc/ha
    expect(Math.round(m.priceByCrop["Milho"] * 100) / 100).toBe(60);
    expect(Math.round(m.breakevenByCrop["Milho"] * 100) / 100).toBe(50);
    // mudar só o preço de um talhão muda o ponto de equilíbrio da cultura
    const f2 = [{ ...fields[0], price_override: 80 }, fields[1]];
    const m2 = computeMetrics(aggregateFarm(f2 as never, costs as never, prices as never));
    expect(m2.breakevenByCrop["Milho"] < 50).toBe(true);
  });
});
