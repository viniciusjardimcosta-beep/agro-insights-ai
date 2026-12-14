import { describe, expect, it } from "vitest";
import {
  buildExportPayload,
  exportFileName,
  stripForbidden,
  EXPORT_VERSION,
  type ExportSource,
} from "./account-export";

const empty: ExportSource = {
  profile: null,
  properties: null,
  fields: null,
  costs: null,
  prices: null,
  diagnostics: null,
  scenarios: null,
  alerts: null,
  threads: null,
  messages: null,
};

describe("exportação de dados do usuário", () => {
  it("usuário sem dados gera pacote válido e vazio", () => {
    const out = buildExportPayload(empty, "2026-01-01T00:00:00.000Z");
    expect(out.export_version).toBe(EXPORT_VERSION);
    expect(out.generated_at).toBe("2026-01-01T00:00:00.000Z");
    expect(out.profile).toEqual({});
    expect(out.properties).toEqual([]);
    expect(out.ai_threads).toEqual([]);
  });

  it("remove user_id, correlation_id e qualquer chave sensível", () => {
    const row = stripForbidden({
      id: "1",
      user_id: "u1",
      correlation_id: "c1",
      access_token: "abc",
      Authorization: "Bearer x",
      password: "y",
      amount: 100,
    });
    expect(row).toEqual({ id: "1", amount: 100 });
  });

  it("não inclui user_id em nenhuma coleção exportada", () => {
    const out = buildExportPayload({
      ...empty,
      profile: { id: "u1", name: "Ana", email: "a@x.com" },
      properties: [{ id: "p1", user_id: "u1", name: "Santa Maria" }],
      fields: [{ id: "f1", user_id: "u1", property_id: "p1", crop: "soja" }],
      costs: [{ id: "c1", user_id: "u1", field_id: "f1", amount: 10 }],
      prices: [{ id: "pr1", user_id: "u1", crop: "soja", price_per_bag: 130 }],
      diagnostics: [{ id: "d1", user_id: "u1", health_score: 70 }],
      scenarios: [{ id: "s1", user_id: "u1", name: "Cenário" }],
      alerts: [{ id: "a1", user_id: "u1", alert_key: "k" }],
    });
    const json = JSON.stringify(out);
    expect(json).not.toContain("user_id");
    expect(json).not.toContain("correlation_id");
    expect(out.costs[0]).toMatchObject({ field_id: "f1", amount: 10 });
  });

  it("agrupa mensagens dentro da conversa correspondente", () => {
    const out = buildExportPayload({
      ...empty,
      threads: [
        { id: "t1", user_id: "u1", title: "Custos" },
        { id: "t2", user_id: "u1", title: "Preços" },
      ],
      messages: [
        { id: "m1", user_id: "u1", thread_id: "t1", role: "user", content: "oi" },
        { id: "m2", user_id: "u1", thread_id: "t1", role: "assistant", content: "olá" },
        { id: "m3", user_id: "u1", thread_id: "t2", role: "user", content: "preço?" },
      ],
    });
    expect((out.ai_threads[0]!["messages"] as unknown[]).length).toBe(2);
    expect((out.ai_threads[1]!["messages"] as unknown[]).length).toBe(1);
    expect(out.ai_threads[0]!["messages"]).not.toHaveProperty("0.thread_id");
  });

  it("descarta mensagens órfãs de conversas de outra origem", () => {
    const out = buildExportPayload({
      ...empty,
      threads: [{ id: "t1", title: "Minha" }],
      messages: [
        { id: "m1", thread_id: "t1", content: "minha" },
        { id: "m2", thread_id: "t-outro", content: "de outro" },
      ],
    });
    expect(JSON.stringify(out)).not.toContain("de outro");
  });

  it("suporta volume grande sem perder registros", () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ id: `c${i}`, user_id: "u1", amount: i }));
    const out = buildExportPayload({ ...empty, costs: many });
    expect(out.costs.length).toBe(5000);
    expect(out.costs[4999]).toEqual({ id: "c4999", amount: 4999 });
  });

  it("nome do arquivo é estável e sem caracteres inválidos", () => {
    const name = exportFileName(new Date("2026-03-04T05:06:07.000Z"));
    expect(name).toBe("da-porteira-meus-dados-2026-03-04-02-06-07.json"); // 05:06 UTC = 02:06 em Brasília
    expect(exportFileName(new Date("2026-11-30T00:52:41.000Z"))).toBe("da-porteira-meus-dados-2026-11-29-21-52-41.json");
    expect(name).not.toMatch(/[:/\\]/);
  });
});

describe("exportação da pecuária", () => {
  it("inclui lotes, custos e vendas, e fica vazio quando não há", () => {
    const empty = buildExportPayload({ profile: null, properties: [], fields: [], costs: [], prices: [], diagnostics: [], scenarios: [], alerts: [], threads: [], messages: [] });
    expect(empty.cattle_lots).toEqual([]);
    expect(empty.cattle_losses).toEqual([]);
    expect(empty.cattle_weighings).toEqual([]);
    const full = buildExportPayload({
      profile: null, properties: [], fields: [], costs: [], prices: [], diagnostics: [], scenarios: [], alerts: [], threads: [], messages: [],
      cattleLots: [{ id: "l1", name: "Lote 1", user_id: "u1" }], cattleCosts: [{ id: "c1", amount: 10 }], cattleSales: [{ id: "s1", amount: 20 }], cattleLosses: [{ id: "b1", head_count: 1 }],
    });
    expect(full.cattle_lots).toHaveLength(1);
    expect(full.cattle_costs[0]).toEqual({ id: "c1", amount: 10 });
    expect(full.cattle_sales).toHaveLength(1);
    expect(full.cattle_losses).toHaveLength(1);
    expect(full.cattle_lots[0]).not.toHaveProperty("user_id");
  });

  it("exporta venda de safra e equipe, trocando created_by pelo nome", () => {
    const out = buildExportPayload({
      profile: null, properties: [], fields: [], costs: [{ id: "c1", amount: 5, created_by: "u1" }], prices: [],
      diagnostics: [], scenarios: [], alerts: [], threads: [], messages: [],
      cropSales: [{ id: "v1", amount: 13000, created_by: "u1" }],
      team: [{ member_id: "u1", display_name: "João", profile: "lancador", permissions: ["lancar_custos"], created_at: "2026-12-01" }],
    });
    expect(out.crop_sales[0]).toEqual({ id: "v1", amount: 13000, lancado_por: "João" });
    expect(out.costs[0]).toEqual({ id: "c1", amount: 5, lancado_por: "João" });
    expect(out.team[0]).toEqual({ nome: "João", perfil: "lancador", permissoes: ["lancar_custos"], desde: "2026-12-01", fazendas: "todas" });
    expect(JSON.stringify(out)).not.toContain("u1");
  });

  it("exporta em quais fazendas a pessoa pode lançar", () => {
    const out = buildExportPayload({
      profile: null, properties: [{ id: "p1", name: "Sede" }], fields: [], costs: [], prices: [],
      diagnostics: [], scenarios: [], alerts: [], threads: [], messages: [],
      team: [{ member_id: "u1", display_name: "Ana", profile: "gerente", permissions: [], property_ids: ["p1"], created_at: "2026-12-01" }],
    });
    expect(out.team[0].fazendas).toEqual(["Sede"]);
  });
});
