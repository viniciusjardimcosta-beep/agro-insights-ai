const DAY = 86_400_000;

export function daysSince(createdAt: string | null | undefined, now: number): number | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / DAY));
}

export function usageLabel(days: number | null): string {
  if (days === null) return "—";
  if (days === 0) return "Criada hoje";
  if (days === 1) return "1 dia";
  if (days < 60) return `${days} dias`;
  const months = Math.floor(days / 30);
  return months === 1 ? "1 mês" : `${months} meses`;
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export interface PlanLine { label: string; detail: string }

export function planLine(a: {
  planCode: string; isTrial: boolean; accessLevel: string; trialEndsAt: string | null;
  currentPeriodEndsAt: string | null; trialDaysRemaining: number; cancelAtPeriodEnd: boolean;
}): PlanLine {
  if (a.planCode === "admin") return { label: "Administrador", detail: "Acesso completo" };
  if (a.isTrial) {
    if (a.accessLevel !== "full") return { label: "Teste encerrado", detail: `Terminou em ${formatDateBR(a.trialEndsAt)}` };
    const d = a.trialDaysRemaining;
    const left = d <= 0 ? "termina hoje" : d === 1 ? "1 dia restante" : `${d} dias restantes`;
    return { label: "Teste gratuito", detail: `${left} · até ${formatDateBR(a.trialEndsAt)}` };
  }
  // Contas sem vencimento (data de 2090 em diante) são vitalícias: não existe renovação a mostrar.
  const endTs = a.currentPeriodEndsAt ? Date.parse(a.currentPeriodEndsAt) : NaN;
  if (!Number.isNaN(endTs) && new Date(endTs).getUTCFullYear() >= 2090) return { label: "Conta vitalícia", detail: "Sem data de vencimento" };
  const end = formatDateBR(a.currentPeriodEndsAt);
  return { label: "Assinatura ativa", detail: a.cancelAtPeriodEnd ? `Cancelada · vale até ${end}` : `Renova em ${end}` };
}
