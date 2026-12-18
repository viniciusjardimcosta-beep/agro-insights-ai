import { describe, expect, it } from "vitest";
import { WHATSAPP_NUMBER, whatsappUrl } from "./contact";

describe("whatsappUrl", () => {
  it("usa o número em formato internacional, só dígitos", () => {
    expect(WHATSAPP_NUMBER).toMatch(/^55\d{10,11}$/);
  });
  it("monta o link com o texto codificado", () => {
    const u = whatsappUrl("Olá, tudo bem?");
    expect(u.startsWith(`https://wa.me/${WHATSAPP_NUMBER}?text=`)).toBe(true);
    expect(u).toContain(encodeURIComponent("Olá, tudo bem?"));
  });
});
