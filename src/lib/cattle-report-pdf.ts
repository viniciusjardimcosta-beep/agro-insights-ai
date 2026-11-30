// PDF do Relatório da Pecuária (jsPDF, só no navegador).
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { BRL, NUM } from "@/lib/calc";
import { downloadPdf } from "@/lib/report";
import { LEDGER_LABEL, balanceText, type CattleReport, type Ledger } from "@/lib/cattle-report";

const d = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "-");
const money = (n: number | null) => (n === null ? "-" : n < 0 ? `-${BRL.format(Math.abs(n))}` : BRL.format(n));
const pct = (n: number | null) => (n === null ? "-" : `${n < 0 ? "-" : ""}${NUM.format(Math.abs(n))}%`);

export function generateCattleReport(input: { report: CattleReport; ledger: Ledger; farmName: string; periodLabel: string; todayIso: string }): void {
  const { report, ledger, farmName, periodLabel, todayIso } = input;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const t = report.totals;
  doc.setFont("helvetica", "bold").setFontSize(18).text("Relatório da Pecuária", 40, 44);
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(90);
  doc.text(`${farmName} · Período: ${periodLabel} · Gerado em ${d(todayIso)}`, 40, 62);
  doc.text(
    `${t.lots} ${t.lots === 1 ? "lote" : "lotes"} · pago nas compras ${money(t.paid)} · custos dos lotes ${money(t.lotCosts)} · vendido ${money(t.sold)} · resultado das vendas ${money(t.result)}` +
      (t.profitPerHead !== null ? ` · ${money(t.profitPerHead)} por cabeça vendida` : "") + (t.returnPct !== null ? ` · ${pct(t.returnPct)} sobre o investido` : ""),
    40, 78, { maxWidth: 760 },
  );
  autoTable(doc, {
    startY: 96,
    head: [["Lote", "Compra", "Cab.", "Pago na compra", "Custos", "Investido", "Custo/cab.", "Última venda", "Vendido", "Resultado", "Lucro/cab.", "% s/ investido", "Situação"]],
    body: report.rows.map((r) => [
      r.lot.name, d(r.purchaseDate), String(r.lot.head_count), money(Number(r.lot.purchase_amount)), money(r.s.lotCosts), money(r.s.invested), money(r.s.costPerHead),
      d(r.lastSaleDate), money(r.s.soldAmount), money(r.s.result), money(r.profitPerHead), pct(r.s.returnPct),
      r.status === "aberto" ? `Aberto (${r.s.headsLeft} na fazenda)` : "Encerrado",
    ]),
    foot: [["Total", "", String(t.heads), money(t.paid), money(t.lotCosts), money(t.invested), "", "", money(t.sold), money(t.result), money(t.profitPerHead), pct(t.returnPct), ""]],
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [22, 101, 52] },
    footStyles: { fillColor: [235, 245, 238], textColor: 30 },
    margin: { left: 40, right: 40 },
  });
  const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  doc.setFontSize(9).setTextColor(90);
  const notes = [
    "Um lote entra no período se foi comprado ou teve venda nele; os números são sempre do lote inteiro.",
    "Resultado = vendido menos a parte do investido (compra + custos) que corresponde às cabeças já vendidas. Em lote aberto, é só das vendas parciais.",
    `Custos gerais da fazenda lançados no período (cerca, trator, roçada...): ${money(report.generalCosts)}, fora da tabela acima.`,
  ];
  doc.text(notes, 40, y + 20, { maxWidth: 760 });
  // Extrato: tudo que entrou e saiu no período
  doc.addPage();
  doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(0).text("Extrato de movimentações", 40, 44);
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(90);
  doc.text(`Saiu ${money(ledger.out)} · Entrou ${money(ledger.in)} · Saldo do período: ${balanceText(ledger.balance, (n) => BRL.format(n))}`, 40, 62);
  autoTable(doc, {
    startY: 76,
    head: [["Data", "Tipo", "Lote", "Detalhe", "Valor"]],
    body: ledger.entries.map((x) => [d(x.date), LEDGER_LABEL[x.kind], x.lotName ?? "-", x.text || "-", x.amount === 0 ? "-" : money(x.amount)]),
    foot: [["", "", "", "Saldo do período", money(ledger.balance)]],
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [22, 101, 52] },
    footStyles: { fillColor: [235, 245, 238], textColor: 30 },
    columnStyles: { 4: { halign: "right" } },
    margin: { left: 40, right: 40 },
  });
  downloadPdf(doc, `relatorio-pecuaria-${todayIso}.pdf`);
}
