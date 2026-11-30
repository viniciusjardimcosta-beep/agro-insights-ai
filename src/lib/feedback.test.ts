import { describe, expect, it } from "vitest";
import { cleanAnswers, validateAnswers, type Answers } from "./feedback";

const ok: Answers = {
  perfil: "Só gado", tam_gado: "Até 100 cabeças", controle_hoje: ["Caderno"], usou_gado: ["Foto do caderno"],
  contribui: 4, relevancia: 5, facilidade: 4, habito: 3, atrapalhou: "nada", faltou: "Importar planilha de compras", indicaria: 9, preco: 150,
};
describe("validateAnswers", () => {
  it("respostas completas passam (contato é opcional)", () => {
    expect(validateAnswers(ok)).toEqual({});
  });
  it("falta obrigatória e opção inventada dão erro", () => {
    const e = validateAnswers({ ...ok, perfil: undefined as never, preco: -5 });
    expect(e.perfil).toBeDefined();
    expect(e.preco).toBeDefined();
  });
  it("texto curto ou repetido ('....', 'aaaa') não vale", () => {
    expect(validateAnswers({ ...ok, faltou: "...." }).faltou).toBeDefined();
    expect(validateAnswers({ ...ok, faltou: "aaaaaaaaa" }).faltou).toBeDefined();
    expect(validateAnswers({ ...ok, atrapalhou: "ok" }).atrapalhou).toBeDefined();
    expect(validateAnswers({ ...ok, atrapalhou: "nada" })).toEqual({});
  });
  it("nota fora da escala e lista vazia dão erro", () => {
    expect(validateAnswers({ ...ok, indicaria: 11 }).indicaria).toBeDefined();
    expect(validateAnswers({ ...ok, facilidade: 0 }).facilidade).toBeDefined();
    expect(validateAnswers({ ...ok, usou_gado: [] }).usou_gado).toBeDefined();
  });
});
describe("dois públicos", () => {
  it("só gado não precisa responder lavoura; só lavoura não precisa responder gado; os dois respondem as duas", () => {
    expect(validateAnswers(ok)).toEqual({});
    const lav: Answers = { ...ok, perfil: "Só lavoura", tam_lavoura: "Até 100 ha", usou_lavoura: ["Simulador"] };
    delete (lav as Record<string, unknown>).tam_gado; delete (lav as Record<string, unknown>).usou_gado;
    expect(validateAnswers(lav)).toEqual({});
    const both: Answers = { ...ok, perfil: "Lavoura e gado" };
    const e = validateAnswers(both);
    expect(e.tam_lavoura).toBeDefined();
    expect(e.usou_lavoura).toBeDefined();
    expect(e.tam_gado).toBeUndefined();
  });
  it("preço é número livre (0 vale; texto não)", () => {
    expect(validateAnswers({ ...ok, preco: 0 })).toEqual({});
    expect(validateAnswers({ ...ok, preco: "cem" as never }).preco).toBeDefined();
  });
  it("respostas de pergunta que não se aplica são descartadas", () => {
    const c = cleanAnswers({ ...ok, usou_lavoura: ["Simulador"] });
    expect((c as Record<string, unknown>).usou_lavoura).toBeUndefined();
  });
});
describe("cleanAnswers", () => {
  it("ignora chaves desconhecidas e apara texto", () => {
    const c = cleanAnswers({ ...ok, faltou: "  planilha  ", hack: "x" } as Answers);
    expect(c.faltou).toBe("planilha");
    expect((c as Record<string, unknown>).hack).toBeUndefined();
  });
});
