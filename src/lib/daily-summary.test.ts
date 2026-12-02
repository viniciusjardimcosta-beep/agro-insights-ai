import { describe, expect, it } from "vitest";
import { buildSummaryEmail, cancelToken, groupByPerson, readCancelToken, yesterdayWindow } from "./daily-summary";

const OWNER = "11111111-1111-1111-1111-111111111111";
const JOAO = "22222222-2222-2222-2222-222222222222";

describe("resumo diário", () => {
  it("agrupa por pessoa e o dono vira Você", () => {
    const p = groupByPerson([
      { kind: "cost", amount: 100, by: JOAO }, { kind: "cost", amount: 50.5, by: JOAO },
      { kind: "sale", amount: 1000, by: JOAO }, { kind: "loss", amount: 0, by: null }, { kind: "cost", amount: 10, by: null },
    ], { [JOAO]: "João" }, OWNER);
    expect(p[0].name).toBe("Você");
    expect(p[0].losses).toBe(1);
    expect(p[1].name).toBe("João");
    expect(p[1].costs).toBe(2);
    expect(p[1].costsAmount).toBe(150.5);
    expect(p[1].salesAmount).toBe(1000);
  });
  it("sem lançamento não gera e-mail", () => {
    expect(buildSummaryEmail([], "01/12/2026", "https://x", "https://y")).toBe(null);
  });
  it("e-mail traz totais e link de cancelar, e escapa HTML", () => {
    const m = buildSummaryEmail([{ name: "<b>Ana</b>", costs: 1, costsAmount: 10, sales: 0, salesAmount: 0, losses: 0 }], "01/12/2026", "https://app", "https://cancel")!;
    expect(m.text).toContain("https://cancel");
    expect(m.html.includes("<b>Ana</b>")).toBe(false);
    expect(m.subject).toContain("01/12/2026");
  });
  it("token de cancelar confere e rejeita adulterado", async () => {
    const t = await cancelToken(OWNER, "segredo");
    expect(await readCancelToken(t, "segredo")).toBe(OWNER);
    expect(await readCancelToken(t, "outro")).toBe(null);
    expect(await readCancelToken(t.slice(0, -1) + "0", "segredo")).toBe(null);
    expect(await readCancelToken("lixo", "segredo")).toBe(null);
  });
  it("ontem no horário de Brasília", () => {
    const w = yesterdayWindow(new Date("2026-12-02T02:00:00Z")); // 23h de 01/12 em Brasília
    expect(w.day).toBe("2026-11-30");
    expect(w.from).toBe("2026-11-30T03:00:00.000Z");
    expect(w.to).toBe("2026-12-01T03:00:00.000Z");
    expect(w.label).toBe("30/11/2026");
  });
});
