import { describe, expect, it } from "vitest";
import { lotGmd, weightSeries } from "./cattle-weight";
import { cattleAlerts } from "./cattle-alerts";

const lot = { id: "L1", name: "Lote 1", phase: "engorda", head_count: 10, entry_date: "2026-01-01", entry_avg_weight_kg: 300, purchase_amount: 30000, status: "ativo", notes: null, property_id: "P1" };
const w = (date: string, kg: number, id = date) => ({ id, lot_id: "L1", date, avg_weight_kg: kg });

describe("GMD", () => {
  it("sem entrada nem pesagem não tem peso", () => {
    expect(lotGmd({ ...lot, entry_avg_weight_kg: null } as never, [], "2026-03-01")).toBe(null);
  });
  it("só a entrada: peso e dias, sem ganho", () => {
    const g = lotGmd(lot as never, [], "2026-03-02")!;
    expect(g.lastKg).toBe(300);
    expect(g.total).toBe(null);
    expect(g.daysSinceLast).toBe(60);
  });
  it("ganho total e recente", () => {
    const ws = [w("2026-02-01", 330), w("2026-03-02", 390)];
    const g = lotGmd(lot as never, ws, "2026-03-02")!;
    expect(g.total).toBe(Math.round((90 / 60) * 1000) / 1000); // 300 -> 390 em 60 dias
    expect(g.recent).toBe(Math.round((60 / 29) * 1000) / 1000); // 330 -> 390 em 29 dias
    expect(g.gainKg).toBe(90);
  });
  it("mesma data da entrada: não divide por zero", () => {
    const g = lotGmd(lot as never, [w("2026-01-01", 310)], "2026-01-10")!;
    expect(g.total).toBe(null);
  });
  it("ordena entrada antes da pesagem do mesmo dia", () => {
    expect(weightSeries(lot as never, [w("2026-01-01", 310)])[0].source).toBe("entrada");
  });
});

describe("alertas da pecuária", () => {
  const none: never[] = [];
  it("lote que nunca foi pesado há mais de 60 dias", () => {
    const a = cattleAlerts([lot as never], none, none, none, none, "2026-03-15");
    expect(a.map((x) => x.alert_key)).toEqual(["pecuaria-pesagem:L1"]);
  });
  it("recém-entrado não alerta", () => {
    expect(cattleAlerts([lot as never], none, none, none, none, "2026-02-01")).toEqual([]);
  });
  it("GMD baixo na engorda", () => {
    const a = cattleAlerts([lot as never], none, none, none, [w("2026-02-01", 305), w("2026-03-05", 310)] as never, "2026-03-06");
    expect(a.some((x) => x.alert_key === "pecuaria-gmd:L1")).toBe(true);
  });
  it("GMD bom não alerta", () => {
    const a = cattleAlerts([lot as never], none, none, none, [w("2026-02-01", 330), w("2026-03-05", 390)] as never, "2026-03-06");
    expect(a).toEqual([]);
  });
  it("perda alta", () => {
    const a = cattleAlerts([lot as never], none, none, [{ id: "x", lot_id: "L1", date: "2026-01-20", head_count: 1 }] as never, [w("2026-02-20", 340)] as never, "2026-03-01");
    expect(a[0].alert_key).toBe("pecuaria-perda:L1");
    expect(a[0].severity).toBe("high");
  });
  it("lote vendido inteiro e lote de cria não alertam de pesagem", () => {
    const sold = [{ id: "s", lot_id: "L1", date: "2026-02-01", head_count: 10, amount: 1 }] as never;
    expect(cattleAlerts([lot as never], none, sold, none, none, "2026-09-01")).toEqual([]);
    expect(cattleAlerts([{ ...lot, phase: "cria" } as never], none, none, none, none, "2026-09-01")).toEqual([]);
  });
});

describe("alerta de GMD coerente com o cartão", () => {
  const none: never[] = [];
  it("usa o ganho desde a entrada (300 -> 312 em 89 dias = 0,13)", () => {
    const l = { ...lot, entry_date: "2026-09-03" };
    const ws = [{ id: "a", lot_id: "L1", date: "2026-09-03", avg_weight_kg: 305 }, { id: "b", lot_id: "L1", date: "2026-12-01", avg_weight_kg: 312 }];
    const g = lotGmd(l as never, ws as never, "2026-12-02")!;
    const a = cattleAlerts([l as never], none, none, none, ws as never, "2026-12-02").find((x) => x.alert_key === "pecuaria-gmd:L1")!;
    expect(a.metric_value).toBe(`${Math.round(g.total! * 100) / 100}`.replace(".", ",") + " kg/dia");
    expect(a.title).toBe("Ganho de peso baixo: Lote 1");
  });
  it("não repete a palavra Lote no título", () => {
    const a = cattleAlerts([{ ...lot, name: "Lote 12" } as never], none, none, none, none, "2026-12-02");
    expect(a[0].title).toBe("Sem pesagem: Lote 12");
  });
});
