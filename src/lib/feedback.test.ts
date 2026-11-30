import { describe, expect, it } from "vitest";
import { cleanAnswers, validateAnswers, type Answers } from "./feedback";

const ok: Answers = {
  perfil: "Só gado", tamanho: "Pequena (até 100 ha ou 100 cabeças)", controle_hoje: ["Caderno"], mais_usou: ["Foto do caderno"],
  facilidade: 4, atrapalhou: "nada", faltou: "Importar planilha de compras", indicaria: 9, preco: "R$ 30 a R$ 59",
};
describe("validateAnswers", () => {
  it("respostas completas passam (contato é opcional)", () => {
    expect(validateAnswers(ok)).toEqual({});
  });
  it("falta obrigatória e opção inventada dão erro", () => {
    const e = validateAnswers({ ...ok, perfil: undefined as never, preco: "R$ 1" });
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
    expect(validateAnswers({ ...ok, mais_usou: [] }).mais_usou).toBeDefined();
  });
});
describe("cleanAnswers", () => {
  it("ignora chaves desconhecidas e apara texto", () => {
    const c = cleanAnswers({ ...ok, faltou: "  planilha  ", hack: "x" } as Answers);
    expect(c.faltou).toBe("planilha");
    expect((c as Record<string, unknown>).hack).toBeUndefined();
  });
});
