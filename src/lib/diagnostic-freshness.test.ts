import { describe, expect, it } from "vitest";
import { diagnosticFreshness } from "@/lib/diagnostic-freshness";
import { formatDateBR, ptPercentDecimals } from "@/lib/format-pt";

describe("diagnosticFreshness", () => {
  const live = { totalRevenue: 370000, totalCost: 161000 };

  it("não alerta quando os valores batem", () => {
    expect(diagnosticFreshness({ revenue: 370000, costs: 161000 }, live)).toEqual({ stale: false, changes: [] });
  });

  it("tolera diferença de centavos", () => {
    expect(diagnosticFreshness({ revenue: 370000.4, costs: 160999.6 }, live).stale).toBe(false);
  });

  it("alerta quando a receita mudou (caso real: preço da soja alterado)", () => {
    const r = diagnosticFreshness({ revenue: 344000, costs: 161000 }, live);
    expect(r.stale).toBe(true);
    expect(r.changes).toEqual([{ label: "Receita", saved: 344000, live: 370000 }]);
  });

  it("lista receita e custos quando ambos mudaram", () => {
    const r = diagnosticFreshness({ revenue: 100, costs: 50 }, live);
    expect(r.changes.map((c) => c.label)).toEqual(["Receita", "Custos"]);
  });

  it("não alarma sem valores guardados", () => {
    expect(diagnosticFreshness(null, live).stale).toBe(false);
    expect(diagnosticFreshness({}, live).stale).toBe(false);
    expect(diagnosticFreshness({ revenue: "x", costs: NaN }, live).stale).toBe(false);
  });
});

describe("ptPercentDecimals", () => {
  it("troca ponto por vírgula só em percentuais", () => {
    expect(ptPercentDecimals("Margem líquida 53.2% (acima de 50%)")).toBe("Margem líquida 53,2% (acima de 50%)");
    expect(ptPercentDecimals("Custo/ha 10% a 20% acima da média: Talhão 1 +12.0%")).toBe(
      "Custo/ha 10% a 20% acima da média: Talhão 1 +12,0%",
    );
    expect(ptPercentDecimals("Ponto de equilíbrio 50% a 65%: Talhão 1 56.6%")).toBe(
      "Ponto de equilíbrio 50% a 65%: Talhão 1 56,6%",
    );
  });
  it("não altera valores sem percentual nem textos já em vírgula", () => {
    expect(ptPercentDecimals("R$ 5.971,43 por ha")).toBe("R$ 5.971,43 por ha");
    expect(ptPercentDecimals("Todos os talhões lucrativos")).toBe("Todos os talhões lucrativos");
    expect(ptPercentDecimals("Margem 53,2%")).toBe("Margem 53,2%");
  });
});

describe("formatDateBR", () => {
  it("converte AAAA-MM-DD para DD/MM/AAAA sem deslocar o dia", () => {
    expect(formatDateBR("2026-11-09")).toBe("09/11/2026");
    expect(formatDateBR("2026-01-01")).toBe("01/01/2026");
    expect(formatDateBR("2026-12-31T23:59:59Z")).toBe("31/12/2026");
  });
  it("devolve vazio ou o original quando não é data", () => {
    expect(formatDateBR(null)).toBe("");
    expect(formatDateBR(undefined)).toBe("");
    expect(formatDateBR("")).toBe("");
    expect(formatDateBR("ontem")).toBe("ontem");
  });
});

describe("talhões, preços e produtividades", () => {
  it("avisa quando a impressão digital muda mesmo com receita e custo iguais", () => {
    const r = diagnosticFreshness({ revenue: 100, costs: 50, signature: "a:soja:10:160:60" }, { totalRevenue: 100, totalCost: 50, signature: "a:soja:10:160:60|b:soja:5:0:0" });
    expect(r.stale).toBe(true);
    expect(r.changes[0].note !== undefined).toBe(true);
  });
  it("não avisa quando é igual", () => {
    const r = diagnosticFreshness({ revenue: 100, costs: 50, signature: "x" }, { totalRevenue: 100, totalCost: 50, signature: "x" });
    expect(r.stale).toBe(false);
  });
});
