import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BRL } from "@/lib/calc";
import { useFarm } from "@/lib/farm-selection";
import { cattleOfFarm } from "@/lib/farms";
import { listCattle } from "@/lib/cattle.functions";
import { summarizeFarm, type CattleCost, type CattleLoss, type CattleSale, type Lot } from "@/lib/cattle";
import { combineProperty } from "@/lib/property-overview";

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const money = (n: number) => (n < 0 ? `prejuízo de ${BRL.format(Math.abs(n))}` : BRL.format(n));

/** Lavoura + pecuária num resultado só (para quem tem as duas). `lavouraProfit` = null quando ainda não há receita calculável. */
export function PropertyOverviewCard({ lavouraProfit }: { lavouraProfit: number | null }) {
  const q = useQuery({ queryKey: ["cattle"], queryFn: () => listCattle() });
  const farmSel = useFarm();
  const today = todayIso();
  const sum = useMemo(() => {
    const { lots, costs, sales, losses } = cattleOfFarm(
      { lots: (q.data?.lots ?? []) as Lot[], costs: (q.data?.costs ?? []) as CattleCost[], sales: (q.data?.sales ?? []) as CattleSale[], losses: (q.data?.losses ?? []) as CattleLoss[] },
      farmSel.selected?.id ?? null,
    );
    return { has: lots.length > 0 || costs.length > 0, farm: summarizeFarm(lots, costs, sales, today, losses) };
  }, [q.data, farmSel.selected?.id, today]);

  if (q.isLoading || !q.data?.ready || !sum.has) return null;
  const o = combineProperty(lavouraProfit, sum.farm);
  const row = (label: string, value: string, tone?: number | null) => (
    <p className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium ${tone != null && tone < 0 ? "text-destructive" : ""}`}>{value}</span>
    </p>
  );
  return (
    <Card className="shadow-[var(--shadow-card)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{farmSel.selected ? `Resultado de ${farmSel.selected.name}` : "Resultado da propriedade"} · lavoura + pecuária</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {row("Lavoura (lucro estimado)", o.lavouraProfit === null ? "ainda sem receita calculável" : money(o.lavouraProfit), o.lavouraProfit)}
        {row("Pecuária (vendas feitas, depois dos custos gerais)", money(o.cattleResult), o.cattleResult)}
        <div className="border-t pt-2">{row("Resultado total", money(o.total), o.total)}</div>
        <p className="text-xs text-muted-foreground">
          Na pecuária entra só o gado já vendido: {o.cattleInvestedInStock > 0 ? `os ${BRL.format(o.cattleInvestedInStock)} investidos nas cabeças que ainda estão na fazenda ficam de fora até a venda. ` : ""}
          Custos de cada lote e da lavoura já estão dentro de cada resultado.
        </p>
      </CardContent>
    </Card>
  );
}
