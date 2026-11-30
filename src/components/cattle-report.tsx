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
import type { CattleCost, CattleLoss, CattleSale, Lot } from "@/lib/cattle";
import { PERIOD_LABEL, buildCattleReport, periodRange, type PeriodKind } from "@/lib/cattle-report";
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
      generateCattleReport({ report, farmName, periodLabel: label, todayIso: today });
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
          <Button variant="outline" className="sm:ml-auto" onClick={pdf} disabled={busy || report.rows.length === 0 || customInvalid}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : locked ? <Lock className="mr-2 h-4 w-4" /> : <FileDown className="mr-2 h-4 w-4" />}
            Baixar PDF
          </Button>
        </div>

        {customInvalid ? (
          <p className="rounded-md border border-dashed p-3 text-muted-foreground">Escolha a data inicial e a final (a inicial não pode ser depois da final).</p>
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
