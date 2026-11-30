// Relatório da Pecuária: histórico lote a lote por período (compra, venda, gastos, resultado e lucro por cabeça).
import { summarizeLot, type CattleCost, type CattleLoss, type CattleSale, type Lot, type LotSummary } from "./cattle";

export type PeriodKind = "all" | "year" | "12m" | "5y" | "custom";
export type Range = { from: string; to: string } | null;

export const PERIOD_LABEL: Record<PeriodKind, string> = {
  all: "Tudo (desde o começo)",
  year: "Este ano",
  "12m": "Últimos 12 meses",
  "5y": "Últimos 5 anos",
  custom: "Escolher datas",
};

function shiftYears(iso: string, years: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y - years, m - 1, d));
  // 29/02 em ano não bissexto cai em 01/03: volta para o último dia de fevereiro
  if (dt.getUTCMonth() !== m - 1) dt.setUTCDate(0);
  return dt.toISOString().slice(0, 10);
}

/** Período escolhido -> datas (AAAA-MM-DD). `null` = sem filtro. Datas personalizadas vazias ou invertidas = sem filtro. */
export function periodRange(kind: PeriodKind, todayIso: string, custom?: { from: string; to: string }): Range {
  if (kind === "all") return null;
  if (kind === "year") return { from: `${todayIso.slice(0, 4)}-01-01`, to: todayIso };
  if (kind === "12m") return { from: shiftYears(todayIso, 1), to: todayIso };
  if (kind === "5y") return { from: shiftYears(todayIso, 5), to: todayIso };
  if (!custom || !custom.from || !custom.to || custom.from > custom.to) return null;
  return { from: custom.from, to: custom.to };
}

const inRange = (d: string, r: Range) => !r || (d >= r.from && d <= r.to);
const cents = (n: number) => Math.round(n * 100) / 100;

export type ReportRow = {
  lot: Lot;
  s: LotSummary;
  purchaseDate: string;
  lastSaleDate: string | null;
  salesCount: number;
  /** resultado ÷ cabeças vendidas; null se nada foi vendido */
  profitPerHead: number | null;
  status: "aberto" | "encerrado";
};

export type CattleReport = {
  rows: ReportRow[];
  totals: {
    lots: number;
    heads: number;
    paid: number;
    lotCosts: number;
    invested: number;
    sold: number;
    result: number;
    headsSold: number;
    profitPerHead: number | null;
    returnPct: number | null;
  };
  generalCosts: number;
};

/**
 * Um lote entra no período se foi comprado nele ou teve alguma venda nele.
 * Os números do lote são sempre os do lote inteiro (não são cortados pelas datas), para bater com a tela do lote.
 */
export function buildCattleReport(
  lots: Lot[], costs: CattleCost[], sales: CattleSale[], losses: CattleLoss[], todayIso: string, range: Range,
): CattleReport {
  const rows: ReportRow[] = [];
  for (const lot of lots) {
    const mine = sales.filter((s) => s.lot_id === lot.id);
    if (!(inRange(lot.entry_date, range) || mine.some((s) => inRange(s.date, range)))) continue;
    const s = summarizeLot(lot, costs, sales, todayIso, losses);
    const dates = mine.map((x) => x.date).sort();
    rows.push({
      lot, s,
      purchaseDate: lot.entry_date,
      lastSaleDate: dates.at(-1) ?? null,
      salesCount: mine.length,
      profitPerHead: s.result !== null && s.headsSold > 0 ? cents(s.result / s.headsSold) : null,
      status: s.headsLeft > 0 ? "aberto" : "encerrado",
    });
  }
  rows.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
  let paid = 0, lotCosts = 0, invested = 0, sold = 0, result = 0, headsSold = 0, heads = 0, investedOfSold = 0;
  for (const r of rows) {
    heads += r.lot.head_count;
    paid += Number(r.lot.purchase_amount);
    lotCosts += r.s.lotCosts;
    invested += r.s.invested;
    sold += r.s.soldAmount;
    if (r.s.result !== null) {
      result += r.s.result;
      headsSold += r.s.headsSold;
      investedOfSold += r.s.soldAmount - r.s.result; // parte do investido que as vendas levaram
    }
  }
  const generalCosts = cents(costs.filter((c) => c.lot_id === null && inRange(c.date, range)).reduce((a, c) => a + Number(c.amount), 0));
  return {
    rows,
    totals: {
      lots: rows.length, heads, paid: cents(paid), lotCosts: cents(lotCosts), invested: cents(invested), sold: cents(sold),
      result: cents(result), headsSold,
      profitPerHead: headsSold > 0 ? cents(result / headsSold) : null,
      returnPct: investedOfSold > 0 ? Math.round((result / investedOfSold) * 1000) / 10 : null,
    },
    generalCosts,
  };
}

// ---------------------------------------------------------------- extrato de movimentações
export type LedgerKind = "compra" | "custo_lote" | "custo_geral" | "venda" | "baixa";
export type LedgerEntry = {
  id: string;
  date: string;
  kind: LedgerKind;
  lotName: string | null;
  text: string;
  /** saiu (negativo) ou entrou (positivo) dinheiro; baixa não mexe no caixa (0) */
  amount: number;
};
export type Ledger = { entries: LedgerEntry[]; out: number; in: number; balance: number };

export const LEDGER_LABEL: Record<LedgerKind, string> = {
  compra: "Compra de gado", custo_lote: "Custo do lote", custo_geral: "Custo geral", venda: "Venda", baixa: "Baixa (sem dinheiro)",
};

/** Tudo que entrou e saiu no período, do mais recente para o mais antigo, com total de saídas, entradas e saldo. */
export function buildLedger(lots: Lot[], costs: CattleCost[], sales: CattleSale[], losses: CattleLoss[], range: Range): Ledger {
  const name = new Map(lots.map((l) => [l.id, l.name]));
  const e: LedgerEntry[] = [];
  for (const l of lots) {
    if (inRange(l.entry_date, range)) e.push({ id: `p-${l.id}`, date: l.entry_date, kind: "compra", lotName: l.name, text: `${l.head_count} ${l.head_count === 1 ? "cabeça" : "cabeças"}`, amount: -cents(Number(l.purchase_amount)) });
  }
  for (const c of costs) {
    if (!inRange(c.date, range)) continue;
    const general = c.lot_id === null;
    e.push({ id: `c-${c.id}`, date: c.date, kind: general ? "custo_geral" : "custo_lote", lotName: general ? null : name.get(c.lot_id as string) ?? null, text: [c.category, c.description].filter(Boolean).join(" · "), amount: -cents(Number(c.amount)) });
  }
  for (const s of sales) {
    if (!inRange(s.date, range)) continue;
    e.push({ id: `s-${s.id}`, date: s.date, kind: "venda", lotName: name.get(s.lot_id) ?? null, text: `${s.head_count} ${s.head_count === 1 ? "cabeça" : "cabeças"}${s.arrobas ? ` · ${s.arrobas} @` : ""}`, amount: cents(Number(s.amount)) });
  }
  for (const l of losses) {
    if (!inRange(l.date, range)) continue;
    e.push({ id: `l-${l.id}`, date: l.date, kind: "baixa", lotName: name.get(l.lot_id) ?? null, text: `${l.head_count} ${l.head_count === 1 ? "cabeça" : "cabeças"}${l.cause ? ` · ${l.cause}` : ""}`, amount: 0 });
  }
  e.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const out = cents(e.filter((x) => x.amount < 0).reduce((a, x) => a - x.amount, 0));
  const inn = cents(e.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0));
  return { entries: e, out, in: inn, balance: cents(inn - out) };
}

/** Saldo de caixa em palavras: não é lucro nem prejuízo (lote aberto ainda não foi vendido). */
export function balanceText(balance: number, fmt: (n: number) => string): string {
  const b = Math.round(balance * 100) / 100;
  if (b < 0) return `saíram ${fmt(-b)} a mais do que entraram`;
  if (b > 0) return `entraram ${fmt(b)} a mais do que saíram`;
  return "entrou e saiu o mesmo valor";
}
