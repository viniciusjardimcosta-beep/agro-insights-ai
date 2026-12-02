// Resumo diário por e-mail: funções puras (montar o texto, assinar e conferir o link de cancelar).

export type SummaryEntry = { kind: "cost" | "sale" | "loss"; amount: number; by: string | null };
export type SummaryPerson = { name: string; costs: number; costsAmount: number; sales: number; salesAmount: number; losses: number };

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Agrupa os lançamentos do dia por pessoa. `names` mapeia id do login -> nome; o dono aparece como "Você". */
export function groupByPerson(entries: SummaryEntry[], names: Record<string, string>, ownerId: string): SummaryPerson[] {
  const map = new Map<string, SummaryPerson>();
  for (const e of entries) {
    const key = e.by ?? ownerId;
    const name = key === ownerId ? "Você" : names[key] ?? "Alguém da equipe";
    const p = map.get(key) ?? { name, costs: 0, costsAmount: 0, sales: 0, salesAmount: 0, losses: 0 };
    if (e.kind === "cost") { p.costs++; p.costsAmount += e.amount; }
    else if (e.kind === "sale") { p.sales++; p.salesAmount += e.amount; }
    else p.losses++;
    map.set(key, p);
  }
  return [...map.entries()].sort((a, b) => (a[0] === ownerId ? -1 : b[0] === ownerId ? 1 : a[1].name.localeCompare(b[1].name, "pt-BR"))).map(([, v]) => ({
    ...v, costsAmount: Math.round(v.costsAmount * 100) / 100, salesAmount: Math.round(v.salesAmount * 100) / 100,
  }));
}

function line(p: SummaryPerson): string {
  const parts: string[] = [];
  if (p.costs) parts.push(`${p.costs} ${p.costs === 1 ? "custo" : "custos"} (${BRL.format(p.costsAmount)})`);
  if (p.sales) parts.push(`${p.sales} ${p.sales === 1 ? "venda" : "vendas"} (${BRL.format(p.salesAmount)})`);
  if (p.losses) parts.push(`${p.losses} ${p.losses === 1 ? "baixa" : "baixas"} de animais`);
  return `${p.name}: ${parts.join(", ")}`;
}

export function buildSummaryEmail(people: SummaryPerson[], dayLabel: string, appUrl: string, cancelUrl: string) {
  if (people.length === 0) return null;
  const costs = people.reduce((s, p) => s + p.costsAmount, 0);
  const sales = people.reduce((s, p) => s + p.salesAmount, 0);
  const subject = `AgroIntel AI — resumo de ${dayLabel}`;
  const lines = people.map(line);
  const totals = `Total do dia: ${BRL.format(costs)} em custos e ${BRL.format(sales)} em vendas.`;
  const text = [`Resumo de ${dayLabel}`, "", ...lines, "", totals, "", `Abrir o app: ${appUrl}`, "", `Não quer mais receber? Cancele aqui: ${cancelUrl}`].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#14301f">
<h2 style="margin:0 0 12px">Resumo de ${esc(dayLabel)}</h2>
<ul style="padding-left:18px">${lines.map((l) => `<li style="margin:4px 0">${esc(l)}</li>`).join("")}</ul>
<p><b>${esc(totals)}</b></p>
<p><a href="${esc(appUrl)}" style="background:#15803d;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Abrir o app</a></p>
<p style="font-size:12px;color:#666">Você recebe este e-mail porque ativou o resumo diário no AgroIntel AI. <a href="${esc(cancelUrl)}">Cancelar</a>.</p></div>`;
  return { subject, text, html };
}

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
/** Token do link de cancelar: "<userId>.<assinatura>". Não expira (cancelar deve sempre funcionar). */
export async function cancelToken(userId: string, secret: string): Promise<string> {
  return `${userId}.${await hmac(secret, `resumo-cancelar:${userId}`)}`;
}
export async function readCancelToken(token: string, secret: string): Promise<string | null> {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return safeEqual(sig, await hmac(secret, `resumo-cancelar:${id}`)) ? id : null;
}

/** Janela de "ontem" no horário de Brasília (UTC-3, sem horário de verão): [início, fim) em ISO e o dia AAAA-MM-DD. */
export function yesterdayWindow(now: Date): { day: string; from: string; to: string; label: string } {
  const br = new Date(now.getTime() - 3 * 3600_000);
  const today = Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate());
  const y = new Date(today - 86_400_000);
  const day = y.toISOString().slice(0, 10);
  const from = new Date(today - 86_400_000 + 3 * 3600_000).toISOString();
  const to = new Date(today + 3 * 3600_000).toISOString();
  const [yy, mm, dd] = day.split("-");
  return { day, from, to, label: `${dd}/${mm}/${yy}` };
}
