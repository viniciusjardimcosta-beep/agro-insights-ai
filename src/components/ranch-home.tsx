import { useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Beef } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFarm } from "@/lib/farm-selection";
import { cattleOfFarm } from "@/lib/farms";
import { BRL, NUM } from "@/lib/calc";
import { listCattle } from "@/lib/cattle.functions";
import { summarizeFarm, summarizeLot, summarizeStock, totalSpent, type CattleCost, type CattleLoss, type CattleSale, type Lot } from "@/lib/cattle";

const qCattle = queryOptions({ queryKey: ["cattle"], queryFn: () => listCattle() });

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Início de quem só cria gado: o resumo do rebanho no lugar dos números de lavoura. */
export function RanchHome() {
  const q = useQuery(qCattle);
  const farmSel = useFarm();
  const { lots, costs, sales, losses } = cattleOfFarm(
    { lots: (q.data?.lots ?? []) as Lot[], costs: (q.data?.costs ?? []) as CattleCost[], sales: (q.data?.sales ?? []) as CattleSale[], losses: (q.data?.losses ?? []) as CattleLoss[] },
    farmSel.selected?.id ?? null,
  );
  const today = todayIso();
  const farm = useMemo(() => summarizeFarm(lots, costs, sales, today, losses), [lots, costs, sales, today, losses]);
  const stock = useMemo(() => summarizeStock(lots, costs, sales, today, losses), [lots, costs, sales, today, losses]);

  // Por lote: o que foi pago na compra, os custos lançados nele e o total investido (sugestão de usuário).
  const lotRows = useMemo(
    () =>
      lots
        .map((l) => ({ lot: l, s: summarizeLot(l, costs, sales, today, losses) }))
        .sort((a, b) => Number(a.s.fullySold) - Number(b.s.fullySold)),
    [lots, costs, sales, today, losses],
  );
  const totalPurchase = lots.reduce((n, l) => n + Number(l.purchase_amount || 0), 0);
  const spent = totalSpent(lots, costs);
  const totalLotCosts = lotRows.reduce((n, r) => n + r.s.lotCosts, 0);

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando painel...</p>;

  const cards = [
    { label: "Na fazenda agora", value: `${NUM.format(farm.activeHeads)} ${farm.activeHeads === 1 ? "cabeça" : "cabeças"}`, hint: `${BRL.format(farm.investedInActive)} investidos nelas` },
    { label: "Vendido", value: BRL.format(farm.soldAmount), hint: "" },
    { label: "Resultado dos lotes encerrados", value: farm.lotsResult < 0 ? `prejuízo de ${BRL.format(Math.abs(farm.lotsResult))}` : BRL.format(farm.lotsResult), hint: farm.openSalesResult !== 0 ? `Vendas parciais de lotes abertos: ${farm.openSalesResult < 0 ? "prejuízo de " : ""}${BRL.format(Math.abs(farm.openSalesResult))}` : "", tone: farm.lotsResult < 0 ? "neg" : "pos" },
    { label: "Total que já saiu de dinheiro", value: BRL.format(spent.total), hint: "Compras dos lotes + custos dos lotes + custos gerais" },
    { label: "Custos que não são de lote", value: BRL.format(farm.generalCosts), hint: "Cerca, trator, roçada... Os custos de cada lote ficam dentro do lote" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">{farmSel.selected ? `Rebanho de ${farmSel.selected.name}.` : "Resumo do seu rebanho."}</p>
        </div>
        <Button asChild><Link to="/pecuaria"><Beef className="mr-2 h-4 w-4" />Abrir Pecuária</Link></Button>
      </div>

      {lots.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-muted-foreground">Nenhum lote ainda. Cadastre o primeiro para ver o resumo aqui.</p>
            <Button asChild size="lg" className="font-semibold"><Link to="/pecuaria" search={{ acao: "novo" }}>Cadastrar primeiro lote</Link></Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <Card key={c.label} className="shadow-[var(--shadow-card)]">
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{c.label}</CardTitle></CardHeader>
              <CardContent>
                <p className={`text-2xl font-bold ${c.tone === "neg" ? "text-destructive" : c.tone === "pos" ? "text-primary" : ""}`}>{c.value}</p>
                {c.hint && <p className="mt-1 text-xs text-muted-foreground">{c.hint}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {lots.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Lotes e custos</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ul className="divide-y">
              {lotRows.map(({ lot, s }) => (
                <li key={lot.id} className="py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{lot.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {s.headsLeft > 0 ? `${NUM.format(s.headsLeft)} ${s.headsLeft === 1 ? "cabeça" : "cabeças"} na fazenda` : s.fullySold ? "Encerrado" : "Sem cabeças"}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Compra {BRL.format(Number(lot.purchase_amount || 0))} + custos {BRL.format(s.lotCosts)} = <span className="font-semibold text-foreground">{BRL.format(s.invested)}</span> investidos
                  </p>
                  {s.result !== null ? (
                    <p className={s.result < 0 ? "text-destructive" : "text-primary"}>
                      {s.fullySold ? "Lucro do lote" : `Lucro das ${NUM.format(s.headsSold)} cabeças vendidas`}: {s.result < 0 ? `prejuízo de ${BRL.format(Math.abs(s.result))}` : BRL.format(s.result)}
                    </p>
                  ) : s.headsLeft > 0 ? (
                    <p className="text-xs text-muted-foreground">Lucro: ainda não dá para calcular, este lote não teve venda.</p>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t pt-2">
              <p className="flex justify-between"><span className="text-muted-foreground">Pago nos lotes (compra)</span><span className="font-medium">{BRL.format(totalPurchase)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">Custos dos lotes</span><span className="font-medium">{BRL.format(totalLotCosts)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">Custos que não são de lote (cerca, trator…)</span><span className="font-medium">{BRL.format(farm.generalCosts)}</span></p>
              <p className="flex justify-between border-t pt-1"><span className="font-medium">Total que já saiu de dinheiro</span><span className="font-bold">{BRL.format(spent.total)}</span></p>
            </div>
          </CardContent>
        </Card>
      )}

      {stock.detailed && (
        <Card>
          <CardContent className="space-y-1 p-4 text-sm">
            <p className="font-semibold">Estoque por idade e sexo</p>
            {stock.rows.filter((r) => r.total > 0).map((r) => (
              <p key={r.key}>{r.label}: {NUM.format(r.macho)} machos · {NUM.format(r.femea)} fêmeas{r.semSexo > 0 ? ` · ${r.semSexo} sem sexo` : ""}</p>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
