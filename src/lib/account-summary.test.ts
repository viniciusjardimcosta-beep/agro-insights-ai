import { describe, it, expect } from "vitest";
import { daysSince, usageLabel, planLine } from "./account-summary";

describe("account-summary", () => {
  it("conta dias de uso", () => {
    const now = Date.parse("2026-11-30T12:00:00Z");
    expect(daysSince("2026-11-30T01:00:00Z", now)).toBe(0);
    expect(daysSince("2026-11-23T12:00:00Z", now)).toBe(7);
    expect(daysSince(null, now)).toBeNull();
  });
  it("rotula uso", () => {
    expect(usageLabel(0)).toBe("Criada hoje");
    expect(usageLabel(1)).toBe("1 dia");
    expect(usageLabel(12)).toBe("12 dias");
    expect(usageLabel(95)).toBe("3 meses");
  });
  it("linha do plano", () => {
    const base = { planCode: "trial", isTrial: true, accessLevel: "full", trialEndsAt: "2026-12-07T15:00:00Z", currentPeriodEndsAt: null, trialDaysRemaining: 7, cancelAtPeriodEnd: false };
    expect(planLine(base).label).toBe("Teste gratuito");
    expect(planLine(base).detail).toContain("7 dias restantes");
    expect(planLine({ ...base, accessLevel: "none" }).label).toBe("Teste encerrado");
    expect(planLine({ ...base, planCode: "pro", isTrial: false, currentPeriodEndsAt: "2027-01-01T12:00:00Z" }).label).toBe("Assinatura ativa");
    expect(planLine({ ...base, planCode: "pro", isTrial: false, currentPeriodEndsAt: "2099-12-31T12:00:00Z" }).label).toBe("Conta vitalícia");
  });
});
