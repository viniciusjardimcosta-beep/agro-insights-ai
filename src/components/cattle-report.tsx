import { useMemo, useState } from "react";
import { FileDown, Loader2, Lock } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BRL, NUM } from "@/lib/calc";
import { summarizeLot, type CattleCost, type CattleLoss, type CattleSale, type Lot } from "@/lib/cattle";
import { LEDGER_LABEL, PERIOD_LABEL, balanceText, buildCattleReport, buildLedger, periodRange, type PeriodKind } from "@/lib/cattle-report";
import { useSubscription } from "@/hooks/use-subscription";
import { getMySubscription } from "@/lib/subscription.functions";
import { FEATURES } from "@/lib/entitlements";
import { assertEntitlement } from "@/lib/premium-guard";

const d = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const money = (n: number | null) => (n === null ? "—" : n < 0 ? `prejuízo de ${BRL.format(Math.abs(n))}` : BRL.format(n));
const pct = (n: number | null) => (n === null ? "—" : `${n < 0 ? "−" : "+"}${NUM.format(Math.abs(n))}%`);

type Props = { lots: Lot[]; costs: CattleCost[]; sales: CattleSale[]; losses: CattleLoss[]; today: string; farmName: string };

export function CattleReport({ lots, costs, sales, losses, today, farmName }: Props) {
  const [kind, setKind] = useState<PeriodKind>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { access, can } = useSubscription();
  const locked = !!access && !can(FEATURES.EXECUTIVE_REPORT);
  const getSub = useServerFn(getMySubscription);

  const range = useMemo(() => periodRange(kind, today, { from, to }), [kind, today, from, to]);
  const customInvalid = kind === "custom" && !range;
  const report = useMemo(() => buildCattleReport(lots, costs, sales, losses, today, range), [lots, costs, sales, losses, today, range]);
  const ledger = useMemo(() => buildLedger(lots, costs, sales, losses, range), [lots, costs, sales, losses, range]);
  // Só explica "lote aberto pesa negativo" quando há lote ainda aberto com movimento no período.
  const hasOpenLot = useMemo(() => {
    const names = new Set(ledger.entries.map((e) => e.lotName).filter(Boolean));
    return lots.some((l) => names.has(l.name) && summarizeLot(l, costs, sales, today, losses).headsLeft > 0);
  }, [lots, costs, sales, losses, today, ledger]);
  const [view, setView] = useState<"lotes" | "extrato">("lotes");
  const [all, setAll] = useState(false);
  const t = report.totals;
  const label = kind === "custom" && range ? `${d(range.from)} a ${d(range.to)}` : PERIOD_LABEL[kind];

  async function pdf() {
    if (busy) return;
    if (locked) {
      toast.error("Seu plano não inclui o relatório em PDF. Escolha um plano para baixar.", {
        duration: 12000, action: { label: "Ver assinatura", onClick: () => void navigate({ to: "/configuracoes/assinatura" }) },
      });
      return;
    }
    setBusy(true);
    try {
      assertEntitlement(await getSub(), FEATURES.EXECUTIVE_REPORT);
      const { generateCattleReport } = await import("@/lib/cattle-report-pdf");
      generateCattleReport({ report, ledger, farmName, periodLabel: label, todayIso: today });
    } catch (e) {
      toast.error((e as Error).message || "Não consegui gerar o PDF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Histórico e relatório</CardTitle>
        <p className="text-sm text-muted-foreground">Tudo que você lançou fica guardado. Escolha o período para ver cada lote: compra, venda, gastos e lucro por cabeça.</p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1 sm:w-64">
            <Label htmlFor="rel-periodo">Período</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as PeriodKind)}>
              <SelectTrigger id="rel-periodo"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(PERIOD_LABEL) as PeriodKind[]).map((k) => <SelectItem key={k} value={k}>{PERIOD_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {kind === "custom" && (
            <div className="grid grid-cols-2 gap-2 sm:w-96">
              <div className="space-y-1"><Label htmlFor="rel-de">De</Label><Input id="rel-de" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="rel-ate">Até</Label><Input id="rel-ate" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
            </div>
          )}
          <Button variant="outline" className="sm:ml-auto" onClick={pdf} disabled={busy || (report.rows.length === 0 && ledger.entries.length === 0) || customInvalid}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : locked ? <Lock className="mr-2 h-4 w-4" /> : <FileDown className="mr-2 h-4 w-4" />}
            Baixar PDF
          </Button>
        </div>

        {customInvalid ? (
          <p className="rounded-md border border-dashed p-3 text-muted-foreground">Escolha a data inicial e a final (a inicial não pode ser depois da final).</p>
        ) : (
          <div className="flex gap-2">
            <Button size="sm" variant={view === "lotes" ? "default" : "outline"} onClick={() => setView("lotes")}>Por lote</Button>
            <Button size="sm" variant={view === "extrato" ? "default" : "outline"} onClick={() => setView("extrato")}>Extrato de movimentações</Button>
          </div>
        )}

        {customInvalid ? null : view === "extrato" ? (
          ledger.entries.length === 0 ? (
            <p className="rounded-md border border-dashed p-3 text-muted-foreground">Nenhuma movimentação neste período.</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3 rounded-md bg-muted/40 p-3">
                <Tot label="Saiu" value={BRL.format(ledger.out)} />
                <Tot label="Entrou" value={BRL.format(ledger.in)} />
                <Tot label="Saldo do período" value={ledger.balance < 0 ? `− ${BRL.format(-ledger.balance)}` : BRL.format(ledger.balance)} />
              </div>
              <ul className="divide-y">
                {(all ? ledger.entries : ledger.entries.slice(0, 50)).map((x) => (
                  <li key={x.id} className="flex items-start justify-between gap-3 py-2">
                    <div>
                      <p className="font-medium">{LEDGER_LABEL[x.kind]}{x.lotName ? ` · ${x.lotName}` : ""}</p>
                      <p className="text-xs text-muted-foreground">{d(x.date)}{x.text ? ` · ${x.text}` : ""}</p>
                    </div>
                    <span className={`whitespace-nowrap font-medium ${x.amount > 0 ? "text-primary" : ""}`}>{x.amount === 0 ? "—" : x.amount > 0 ? `+ ${BRL.format(x.amount)}` : `− ${BRL.format(-x.amount)}`}</span>
                  </li>
                ))}
              </ul>
              {!all && ledger.entries.length > 50 && <Button variant="outline" size="sm" onClick={() => setAll(true)}>Mostrar as {ledger.entries.length} movimentações</Button>}
              <p className="text-xs text-muted-foreground">Inclui os custos gerais da fazenda (cerca, trator…). Saldo do período: {balanceText(ledger.balance, (n) => BRL.format(n))}. Não é lucro nem prejuízo.{hasOpenLot ? " Lote ainda aberto pesa negativo porque já houve a compra e ainda não a venda." : ""}</p>
            </>
          )
        ) : report.rows.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-muted-foreground">Nenhum lote comprado ou vendido neste período.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 sm:grid-cols-4">
              <Tot label="Lotes" value={String(t.lots)} />
              <Tot label="Pago nas compras" value={BRL.format(t.paid)} />
              <Tot label="Custos dos lotes" value={BRL.format(t.lotCosts)} />
              <Tot label="Vendido" value={BRL.format(t.sold)} />
              <Tot label="Resultado das vendas" value={money(t.result)} />
              <Tot label="Lucro por cabeça vendida" value={money(t.profitPerHead)} />
              <Tot label="Sobre o investido" value={pct(t.returnPct)} />
              <Tot label="Custos gerais no período" value={BRL.format(report.generalCosts)} />
            </div>
            <ul className="divide-y">
              {report.rows.map((r) => (
                <li key={r.lot.id} className="space-y-1 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{r.lot.name}</span>
                    <span className="text-xs text-muted-foreground">{r.status === "aberto" ? `Aberto · ${NUM.format(r.s.headsLeft)} na fazenda` : "Encerrado"}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                    <Cell label="Compra" value={`${d(r.purchaseDate)} · ${NUM.format(r.lot.head_count)} cab.`} />
                    <Cell label="Pago na compra" value={BRL.format(Number(r.lot.purchase_amount))} />
                    <Cell label="Custos do lote" value={BRL.format(r.s.lotCosts)} />
                    <Cell label="Investido" value={BRL.format(r.s.invested)} />
                    <Cell label="Custo por cabeça" value={BRL.format(r.s.costPerHead)} />
                    <Cell label="Venda" value={r.lastSaleDate ? `${d(r.lastSaleDate)}${r.salesCount > 1 ? ` (última de ${r.salesCount})` : ""}` : "ainda não vendeu"} />
                    <Cell label="Vendido" value={BRL.format(r.s.soldAmount)} />
                    <Cell label="Resultado" value={money(r.s.result)} />
                    <Cell label="Lucro por cabeça" value={money(r.profitPerHead)} />
                    <Cell label="Sobre o investido" value={pct(r.s.returnPct)} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              O lote aparece se foi comprado ou vendido no período, com os números dele inteiros. Resultado = vendido menos a parte do investido que corresponde às cabeças já vendidas.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Tot({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold">{value}</p></div>;
}
function Cell({ label, value }: { label: string; value: string }) {
  return <p className="flex flex-col"><span className="text-xs text-muted-foreground">{label}</span><span>{value}</span></p>;
}
