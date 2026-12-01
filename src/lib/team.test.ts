import { describe, expect, it } from "vitest";
import { PERMISSIONS, can, inviteLink, inviteWhatsappText, scopeLabel, isEntryOnly, normalizePerms, profilePerms, teamErrorMessage } from "./team";

describe("equipe: permissões", () => {
  it("completa dependências", () => {
    expect(normalizePerms(["ver_resultados"])).toEqual(["ver_lancamentos", "ver_resultados"]);
    expect(normalizePerms(["importar_planilha"])).toEqual(["importar_planilha", "lancar_custos"]);
    expect(normalizePerms(["editar_alheios"])).toEqual(["editar_alheios", "ver_lancamentos"]);
  });
  it("rejeita permissão desconhecida", () => {
    expect(() => normalizePerms(["apagar_tudo"])).toThrow();
  });
  it("perfis prontos", () => {
    expect(profilePerms("lancador")).toEqual(["lancar_custos", "lancar_vendas"]);
    expect(can(profilePerms("lancador"), "ver_resultados")).toBe(false);
    expect(can(profilePerms("contador"), "lancar_custos")).toBe(false);
    expect(can(profilePerms("contador"), "ver_resultados")).toBe(true);
    expect(profilePerms("socio").length).toBe(PERMISSIONS.length);
    expect(profilePerms("personalizado", ["lancar_vendas"])).toEqual(["lancar_vendas"]);
  });
  it("lançador é 'só lança'; gerente e contador não", () => {
    expect(isEntryOnly(profilePerms("lancador"))).toBe(true);
    expect(isEntryOnly(profilePerms("gerente"))).toBe(false);
    expect(isEntryOnly(profilePerms("contador"))).toBe(false);
  });
  it("mensagens de erro em português", () => {
    expect(teamErrorMessage("ERROR: seat_limit")).toContain("vagas");
    expect(teamErrorMessage("boom")).toContain("Tente de novo");
  });
  it("monta o link do convite", () => {
    expect(inviteLink("https://agrointelai.com.br/", "abc 1")).toBe("https://agrointelai.com.br/auth?convite=abc%201");
  });
  it("texto do WhatsApp usa o primeiro nome e o link", () => {
    const t = inviteWhatsappText("João da Silva", "https://x/auth?convite=a");
    expect(t).toContain("Oi João!");
    expect(t).toContain("https://x/auth?convite=a");
  });
  it("rótulo do limite por fazenda", () => {
    const farms = [{ id: "a", name: "Sede" }, { id: "b", name: "Retiro" }];
    expect(scopeLabel(null, farms)).toBe("Todas as fazendas");
    expect(scopeLabel([], farms)).toBe("Todas as fazendas");
    expect(scopeLabel(["b"], farms)).toBe("Só: Retiro");
    expect(scopeLabel(["x"], farms)).toBe("Fazenda removida");
  });
});
