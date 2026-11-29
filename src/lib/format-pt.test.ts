import { describe, expect, it } from "vitest";
import { axisBRL } from "./format-pt";

describe("axisBRL", () => {
  it("formata rótulos de eixo em pt-BR sem repetir", () => {
    expect(axisBRL(0)).toBe("R$\u00a00");
    expect(axisBRL(500)).toBe("R$\u00a0500");
    expect(axisBRL(1000)).toBe("R$\u00a01\u00a0mil");
    expect(axisBRL(2500)).toBe("R$\u00a02,5\u00a0mil");
    expect(axisBRL(-3000)).toBe("−R$\u00a03\u00a0mil");
    expect(axisBRL(1_200_000)).toBe("R$\u00a01,2\u00a0mi");
  });
});
