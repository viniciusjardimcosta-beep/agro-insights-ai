/**
 * Troca o ponto decimal por vírgula em percentuais de textos já prontos
 * (ex.: "Margem líquida 53.2% (acima de 50%)" → "Margem líquida 53,2% (...)").
 * Aplicado só na exibição, para que diagnósticos antigos (guardados com ponto)
 * e novos apareçam do mesmo jeito. Não mexe em valores em R$ nem em outros números.
 */
export function ptPercentDecimals(text: string): string {
  return text.replace(/(\d)\.(\d+)(?=\s?%)/g, "$1,$2");
}

/**
 * Data no padrão brasileiro. Recebe "AAAA-MM-DD" (ou um ISO com hora) e devolve "DD/MM/AAAA".
 * Trabalha só com o texto, sem criar Date, para não deslocar o dia por fuso horário.
 * Se o texto não for uma data no formato esperado, devolve o original.
 */
export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Número com 1 casa decimal e vírgula (ex.: 98,6). */
export function pt1(n: number): string {
  return n.toFixed(1).replace(".", ",");
}

/** Rótulo de eixo em reais, curto e sem repetição: R$ 500, R$ 1 mil, R$ 2,5 mil, −R$ 3 mil, R$ 1,2 mi. */
export function axisBRL(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const nf = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  if (abs >= 1_000_000) return `${sign}R$\u00a0${nf(abs / 1_000_000)}\u00a0mi`;
  if (abs >= 1000) return `${sign}R$\u00a0${nf(abs / 1000)}\u00a0mil`;
  return `${sign}R$\u00a0${Math.round(abs).toLocaleString("pt-BR")}`;
}

/** Texto da cota de diagnósticos: "Restam 7 de 10…" ou "Limite atingido… Libera às 14:26." */
export function quotaText(q: { used: number; remaining: number; limit: number; resetAt: string | null }): string {
  if (q.remaining > 0) return `Restam ${q.remaining} de ${q.limit} diagnósticos nas próximas 24 horas.`;
  const hora = q.resetAt ? new Date(q.resetAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : null;
  return `Limite atingido: ${q.used} diagnósticos nas últimas 24 horas.${hora ? ` Libera às ${hora}.` : ""}`;
}

/** Data de hoje (AAAA-MM-DD) no horário do Brasil. `toISOString()` usa UTC e, depois das 21h, já devolve o dia seguinte. */
export function todayBR(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
