import { describe, expect, it } from "vitest";
import { normalizeReferralCode, referralCreditCents, referralLink, summarizeReferrals } from "./referral";

describe("indicação", () => {
  it("código: normaliza e recusa lixo", () => {
    expect(normalizeReferralCode(" abcd2345 ")).toBe("ABCD2345");
    expect(normalizeReferralCode("ABCD234")).toBe(null);
    expect(normalizeReferralCode("ABCD23I5")).toBe(null); // I não existe no alfabeto
    expect(normalizeReferralCode("ABCD23O5")).toBe(null);
    expect(normalizeReferralCode("../../x")).toBe(null);
  });
  it("link", () => {
    expect(referralLink("ABCD2345")).toBe("https://agrointelai.com.br/auth?ind=ABCD2345");
  });
  it("crédito = 50% de uma mensalidade do plano de quem indicou", () => {
    expect(referralCreditCents("pro_monthly")).toBe(4995);
    expect(referralCreditCents("pro_founder_monthly")).toBe(3495);
    expect(referralCreditCents("pro_yearly")).toBe(Math.round(99900 / 12 / 2));
    expect(referralCreditCents("trial")).toBe(null);
    expect(referralCreditCents(null)).toBe(null);
    expect(referralCreditCents("price_123")).toBe(null);
  });
  it("resumo conta indicados, pagantes e descontos", () => {
    const s = summarizeReferrals([
      { status: "pending", credit_cents: null }, { status: "qualified", credit_cents: null },
      { status: "rewarded", credit_cents: 4995 }, { status: "rewarded", credit_cents: 4995 }, { status: "void", credit_cents: null },
    ]);
    expect(s).toEqual({ invited: 4, paid: 3, rewarded: 2, waiting: 1, creditCents: 9990 });
  });
});
