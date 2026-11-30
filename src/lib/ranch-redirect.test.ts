import { describe, expect, it } from "vitest";
import { ranchRedirect } from "./ranch-redirect";

describe("ranchRedirect", () => {
  it("quem tem lavoura nunca é redirecionado", () => {
    expect(ranchRedirect("/custos", true)).toBeNull();
  });
  it("só pecuária: custos vai para a pecuária, outras telas de lavoura para o dashboard", () => {
    expect(ranchRedirect("/custos", false)).toBe("/pecuaria");
    expect(ranchRedirect("/talhoes", false)).toBe("/dashboard");
    expect(ranchRedirect("/relatorios", false)).toBe("/dashboard");
    expect(ranchRedirect("/simulador/x", false)).toBe("/dashboard");
  });
  it("telas do gado e gerais ficam como estão", () => {
    for (const p of ["/dashboard", "/pecuaria", "/propriedades", "/consultor", "/configuracoes", "/configuracoes/assinatura", "/customs"]) expect(ranchRedirect(p, false)).toBeNull();
  });
});
