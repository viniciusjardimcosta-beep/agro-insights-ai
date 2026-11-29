import { describe, expect, it } from "vitest";
import { cleanDescription, parseSpokenCost, wordsToNumber } from "./voice-parse";

const fields = [{ id: "f1", name: "Talhão 1" }, { id: "f2", name: "Talhão 2" }, { id: "f3", name: "Sede" }];
const now = new Date(2026, 10, 9); // 09/11/2026

describe("wordsToNumber", () => {
  it("converte números por extenso", () => {
    expect(wordsToNumber(["quatrocentos", "e", "cinquenta"])).toBe(450);
    expect(wordsToNumber(["mil", "e", "quinhentos"])).toBe(1500);
    expect(wordsToNumber(["dois", "mil"])).toBe(2000);
    expect(wordsToNumber(["vinte", "e", "cinco"])).toBe(25);
    expect(wordsToNumber(["banana"])).toBeNull();
  });
});

describe("parseSpokenCost", () => {
  it("frase completa com dígitos", () => {
    const r = parseSpokenCost("diesel 450 reais talhão 1 ontem", fields, now);
    expect(r.amount).toBe(450);
    expect(r.category).toBe("Diesel");
    expect(r.target).toBe("f1");
    expect(r.date).toBe("2026-11-08");
    expect(r.issues).toEqual([]);
  });
  it("valor por extenso", () => {
    const r = parseSpokenCost("comprei adubo por mil e quinhentos reais hoje", fields, now);
    expect(r.amount).toBe(1500);
    expect(r.category).toBe("Fertilizantes");
    expect(r.date).toBe("2026-11-09");
  });
  it("valor com vírgula e milhar", () => {
    expect(parseSpokenCost("defensivo 1.234,50 reais", fields, now).amount).toBe(1234.5);
    expect(parseSpokenCost("defensivo 1,5 mil", fields, now).amount).toBe(1500);
    expect(parseSpokenCost("diesel 450,75", fields, now).amount).toBe(450.75);
  });
  it("datas: dia N, dd/mm e por extenso", () => {
    expect(parseSpokenCost("diesel 100 dia 5", fields, now).date).toBe("2026-11-05");
    expect(parseSpokenCost("diesel 100 dia 20", fields, now).date).toBe("2026-10-20"); // futuro vira mês anterior
    expect(parseSpokenCost("diesel 100 em 03/10", fields, now).date).toBe("2026-10-03");
    expect(parseSpokenCost("diesel 100 dia 2 de setembro", fields, now).date).toBe("2026-09-02");
    expect(parseSpokenCost("diesel 100 anteontem", fields, now).date).toBe("2026-11-07");
  });
  it("sem data usa hoje", () => {
    expect(parseSpokenCost("diesel 100", fields, now).date).toBe("2026-11-09");
  });
  it("todos os talhões e talhão pelo nome", () => {
    expect(parseSpokenCost("mão de obra 800 todos os talhões", fields, now).target).toBe("all");
    expect(parseSpokenCost("manutenção 300 sede", fields, now).target).toBe("f3");
  });
  it("não confunde o número do talhão com o valor", () => {
    const r = parseSpokenCost("diesel 450 talhão 2", fields, now);
    expect(r.amount).toBe(450);
    expect(r.target).toBe("f2");
    const x = parseSpokenCost("diesel 450 talhão 9", fields, now);
    expect(x.amount).toBe(450);
    expect(x.target).toBeNull();
    expect(x.issues.join(" ")).toContain("talhão");
  });
  it("avisa quando não entende valor ou categoria", () => {
    const r = parseSpokenCost("alguma coisa ontem", fields, now);
    expect(r.amount).toBeNull();
    expect(r.issues).toContain("Não entendi o valor");
    expect(r.issues).toContain("Categoria não reconhecida");
    expect(r.category).toBe("Outros");
  });
  it("descrição fica só com o que descreve o gasto, com acento", () => {
    expect(parseSpokenCost("óleo diesel 450", fields, now).description).toBe("Óleo diesel");
    expect(parseSpokenCost("r$ 2000 combustível talião um", fields, now).description).toBe("Combustível");
    expect(parseSpokenCost("diesel 450 reais talhão 1 ontem", fields, now).description).toBe("Diesel");
    expect(parseSpokenCost("dois mil e manutenção talião dois", fields, now).description).toBe("Manutenção");
    expect(parseSpokenCost("adubo 1.500 reais todos os talhões dia 5 de outubro", fields, now).description).toBe("Adubo");
    expect(parseSpokenCost("manutenção do trator 800 reais", fields, now).description).toBe("Manutenção do trator");
  });
  it("aceita erros comuns do reconhecimento de voz no talhão", () => {
    const r = parseSpokenCost("dois mil e manutenção talião dois", fields, now);
    expect(r.amount).toBe(2000);
    expect(r.category).toBe("Máquinas");
    expect(r.target).toBe("f2");
    expect(parseSpokenCost("diesel 450 tarhão um", fields, now).target).toBe("f1");
    expect(parseSpokenCost("diesel 450 talhão dois", fields, now).target).toBe("f2");
  });
  it("não confunde outras palavras com talhão", () => {
    const r = parseSpokenCost("tarifa 100 reais", fields, now);
    expect(r.amount).toBe(100);
    expect(r.target).toBeNull();
    expect(r.issues.join(" ")).not.toContain("talhão");
  });
});

describe("pecuária: lotes no lugar de talhões", () => {
  const lots = [{ id: "L1", name: "Garrotes de março" }, { id: "L2", name: "Lote 2" }];
  const now = new Date(2026, 10, 12);
  it("acha o lote pela última palavra do nome", () => {
    const r = parseSpokenCost("sal mineral 800 reais lote março", lots, now);
    expect(r.target).toBe("L1");
    expect(r.amount).toBe(800);
    expect(r.category).toBe("Alimentação");
  });
  it("acha o lote pelo nome completo", () => {
    expect(parseSpokenCost("vacina 300 reais garrotes de março", lots, now).target).toBe("L1");
  });
  it("'geral' vira custo geral da fazenda", () => {
    const r = parseSpokenCost("arame 1500 reais geral", lots, now);
    expect(r.target).toBe("all");
    expect(r.category).toBe("Cercas e infraestrutura");
  });
});

describe("ruído de reconhecimento", () => {
  it("não guarda 'São' como descrição", () => {
    expect(cleanDescription("São 1200 geral")).toBe("");
  });
});

describe("nomes de talhão com hífen, espaço ou número falado", () => {
  const fs = [{ id: "ra", name: "R-A" }, { id: "rb", name: "R-B" }, { id: "t1", name: "Talhão 1" }];
  it("R-A, R A e 'r a' são o mesmo talhão", () => {
    expect(parseSpokenCost("diesel 450 reais R-A", fs, now).target).toBe("ra");
    expect(parseSpokenCost("diesel 450 reais r a", fs, now).target).toBe("ra");
    expect(parseSpokenCost("diesel 450 reais talhão R B", fs, now).target).toBe("rb");
  });
  it("talhão um = Talhão 1", () => {
    expect(parseSpokenCost("adubo 300 talhão um", fs, now).target).toBe("t1");
  });
  it("data com barra não é afetada", () => {
    expect(parseSpokenCost("diesel 450 talhão 1 dia 05/11", fs, now).date).toBe("2026-11-05");
  });
});
