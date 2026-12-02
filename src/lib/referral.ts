// Indique e ganhe — regras puras (sem rede nem banco).
import { findPlanVariant } from "@/lib/billing/plans";

export const REFERRAL_STORAGE_KEY = "agrointel:indicacao";
/** Cada amigo que paga a primeira mensalidade rende UM desconto de 50% em uma mensalidade. */
export const REFERRAL_PERCENT = 50;
/** Teto de descontos por pessoa (6 meses de 50% = 3 mensalidades de graça). */
export const REFERRAL_MAX_REWARDS = 6;
export const REFERRAL_CODE_RE = /^[A-HJKMNP-Z2-9]{8}$/;

export const normalizeReferralCode = (raw: string): string | null => {
  const c = raw.trim().toUpperCase();
  return REFERRAL_CODE_RE.test(c) ? c : null;
};

export const referralLink = (code: string, origin = "https://agrointelai.com.br") => `${origin}/auth?ind=${encodeURIComponent(code)}`;

export function referralWhatsappText(link: string): string {
  return `Estou usando o AgroIntel AI para controlar custos e ver o lucro da lavoura e do gado. Teste grátis por 7 dias pelo meu link: ${link}`;
}

/**
 * Valor do desconto em centavos: 50% de UMA mensalidade do plano de quem indicou
 * (plano anual: 50% de 1/12 do valor anual). Plano desconhecido ou sem valor → null (não dá desconto).
 */
export function referralCreditCents(planCode: string | null | undefined): number | null {
  const v = planCode ? findPlanVariant(planCode) : null;
  if (!v || v.amountCents <= 0) return null;
  const month = v.interval === "year" ? v.amountCents / 12 : v.amountCents;
  return Math.round((month * REFERRAL_PERCENT) / 100);
}

export type ReferralStatus = "pending" | "qualified" | "rewarding" | "rewarded" | "void";

/** Resumo para a tela: sem nomes de ninguém. */
export function summarizeReferrals(rows: { status: ReferralStatus; credit_cents: number | null }[]) {
  const paid = rows.filter((r) => r.status === "qualified" || r.status === "rewarding" || r.status === "rewarded").length;
  const rewarded = rows.filter((r) => r.status === "rewarded");
  return {
    invited: rows.filter((r) => r.status !== "void").length,
    paid,
    rewarded: rewarded.length,
    waiting: rows.filter((r) => r.status === "qualified" || r.status === "rewarding").length,
    creditCents: rewarded.reduce((a, r) => a + (r.credit_cents ?? 0), 0),
  };
}

export const CLAIM_MESSAGES: Record<string, string> = {
  ok: "Indicação registrada.",
  invalid: "Esse código de indicação não existe.",
  self: "Você não pode usar o seu próprio código.",
  already: "Esta conta já tem uma indicação registrada.",
  too_late: "A indicação só vale para contas novas, ainda sem assinatura paga.",
};
