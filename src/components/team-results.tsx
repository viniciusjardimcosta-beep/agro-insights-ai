import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BRL, NUM } from "@/lib/calc";
import { buildTeamResults } from "@/lib/team-results";
import { getTeamResultsData } from "@/lib/team-results.functions";
import { toUserMessage } from "@/lib/errors";

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-bold ${tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-destructive" : ""}`}>{value}</p>
    </div>
  );
}
const money = (n: number) => (n < 0 ? `prejuízo de ${BRL.format(Math.abs(n))}` : BRL.format(n));
const tone = (n: number) => (n > 0 ? "good" : n < 0 ? "bad" : undefined);

/** Resultados só para leitura (perfil Contador, Sócio ou quem tem "Ver resultados"). */
export function TeamResults() {
  const q = useQuery({ queryKey: ["team-results"], queryFn: () => getTeamResultsData(), retry: false, staleTime: 0, refetchOnMount: "always" });
  const r = useMemo(() => (q.data ? buildTeamResults({
    fields: q.data.fields, costs: q.data.costs, prices: q.data.prices, cropSales: q.data.cropSales, lots: q.data.lots,
    cattleCosts: q.data.cattleCosts, cattleSales: q.data.cattleSales, cattleLosses: q.data.cattleLosses, todayIso: q.data.today,
  }) : null), [q.data]);

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando resultados…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">{toUserMessage(q.error)}</p>;
  if (!r) return null;
  const t = r.totals;
  const empty = r.fields.length === 0 && r.lots.length === 0;
  const scoped = q.data?.scoped === true; // preços valem para a conta toda: quem tem limite por fazenda não os vê
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">Só leitura. Os números vêm dos lançamentos da fazenda. “Caixa” é o que já foi vendido menos o que já foi gasto, sem previsão de safra.</p>
      {empty && <p className="text-sm text-muted-foreground">Ainda não há talhões nem lotes para mostrar.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Custos da lavoura" value={BRL.format(t.cropCost)} />
        <Stat label="Vendas de safra" value={BRL.format(t.cropSold)} />
        <Stat label="Gasto na pecuária" value={BRL.format(t.cattleSpent)} />
        <Stat label="Vendas de gado" value={BRL.format(t.cattleSold)} />
      </div>
      <Stat label="Caixa (vendido − gasto)" value={money(t.cashResult)} tone={tone(t.cashResult)} />
      {scoped && <p className="text-xs text-muted-foreground">Como seu acesso é de uma fazenda, a previsão de lucro da safra não aparece (ela usa os preços da conta toda).</p>}
      {!scoped && t.missingPriceCrops.length > 0 && <p className="text-xs text-amber-700">Sem preço cadastrado para: {t.missingPriceCrops.join(", ")}. A previsão de lucro desses talhões fica de fora.</p>}

      {r.fields.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Talhões</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {r.fields.map((f) => (
              <div key={f.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{f.name} <span className="font-normal text-muted-foreground">· {f.crop} · {NUM.format(f.area)} ha</span></span>
                  {!f.counted && !scoped && <Badge variant="outline">sem previsão</Badge>}
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">Custo</dt><dd className="text-right">{BRL.format(f.totalCost)}</dd>
                  {f.counted && !scoped && <><dt className="text-muted-foreground">Receita prevista</dt><dd className="text-right">{BRL.format(f.revenue)}</dd>
                  <dt className="text-muted-foreground">Lucro previsto</dt><dd className={`text-right font-medium ${f.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{money(f.profit)}</dd></>}
                  <dt className="text-muted-foreground">Já vendido</dt><dd className="text-right">{f.soldBags > 0 ? `${NUM.format(f.soldBags)} sacas · ` : ""}{BRL.format(f.soldAmount)}</dd>
                </dl>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {r.lots.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Lotes de gado</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {r.lots.map((l) => (
              <div key={l.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{l.name}</span>
                  <Badge variant="outline">{l.headsLeft} na fazenda</Badge>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">Investido</dt><dd className="text-right">{BRL.format(l.invested)}</dd>
                  <dt className="text-muted-foreground">Vendido ({l.headsSold} cab.)</dt><dd className="text-right">{BRL.format(l.soldAmount)}</dd>
                  <dt className="text-muted-foreground">Resultado</dt>
                  <dd className={`text-right font-medium ${l.result === null ? "" : l.result < 0 ? "text-destructive" : "text-emerald-600"}`}>{l.result === null ? "em aberto" : money(l.result)}</dd>
                </dl>
              </div>
            ))}
            {r.generalCattleCosts > 0 && <p className="text-xs text-muted-foreground">Custos gerais da pecuária (sem lote): {BRL.format(r.generalCattleCosts)}</p>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
