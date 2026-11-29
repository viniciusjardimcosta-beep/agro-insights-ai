import { queryOptions, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { axisBRL } from "@/lib/format-pt";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getFarmSnapshot } from "@/lib/data.functions";
import { aggregateFarm, BRL, excludedReason, hasRevenueFields, NUM } from "@/lib/calc";
import { useFarm } from "@/lib/farm-selection";
import { snapshotOfFarm } from "@/lib/farms";
import { PremiumRouteGuard } from "@/components/premium-route-guard";
import { FEATURES } from "@/lib/entitlements";

const q = queryOptions({ queryKey: ["farm-snapshot"], queryFn: () => getFarmSnapshot() });

export const Route = createFileRoute("/_authenticated/relatorios")({
  head: () => ({ meta: [{ title: "Relatórios — AgroIntel AI" }] }),
  component: () => (
    <PremiumRouteGuard feature={FEATURES.EXECUTIVE_REPORT}>
      <Page />
    </PremiumRouteGuard>
  ),
  errorComponent: ({ error }) => <p className="text-destructive">{(error as Error).message}</p>,
});

function Page() {
  const { data, isLoading, error } = useQuery(q);
  const farmSel = useFarm();

  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando relatórios...</p>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  const snapshot = snapshotOfFarm(data ?? { fields: [], costs: [], prices: [], properties: [] }, farmSel.selected?.id ?? null);
  const farm = aggregateFarm(snapshot.fields as never, snapshot.costs as never, snapshot.prices as never);

  // Mesma regra do Custo / ha: só talhões com receita calculável (se nenhum tem, mostra tudo). Os de fora aparecem à parte.
  const outIds = new Set(farm.hasRevenue ? farm.excluded.map((x) => x.field.id) : []);
  const byCategoryMap = new Map<string, number>();
  const outsideByField = new Map<string, Map<string, number>>();
  for (const c of snapshot.costs) {
    if (outIds.has(c.field_id)) {
      const m = outsideByField.get(c.field_id) ?? new Map<string, number>();
      m.set(c.category, (m.get(c.category) ?? 0) + Number(c.amount));
      outsideByField.set(c.field_id, m);
      continue;
    }
    const v = byCategoryMap.get(c.category) ?? 0;
    byCategoryMap.set(c.category, v + Number(c.amount));
  }
  const byCategory = [...byCategoryMap.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);

  // Só talhões com receita calculável entram na comparação e no gráfico; os outros aparecem à parte.
  const ranked = farm.perField.filter(hasRevenueFields);
  const fieldsRanked = [...ranked].sort((a, b) => b.profitPerHa - a.profitPerHa);
  const best = fieldsRanked[0];
  const worst = fieldsRanked[fieldsRanked.length - 1];

  if (snapshot.fields.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">Relatórios</h1>
        <Card className="border-dashed"><CardContent className="py-12 text-center text-muted-foreground">Cadastre talhões e custos para ver os relatórios.</CardContent></Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Relatórios</h1>
        <p className="text-sm text-muted-foreground">Análise comparativa dos seus talhões.</p>
      </div>

      {farm.excluded.length > 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Fora do cálculo: {farm.excluded.map((f) => `${f.field.name} — ${excludedReason(f)}`).join("; ")}. Informe o que falta em Preços ou Talhões para entrar nos relatórios.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardHeader><CardTitle className="text-sm text-muted-foreground">Custo / ha</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{farm.hasRevenue ? BRL.format(farm.costPerHa) : "—"}</div></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-sm text-muted-foreground">Receita estimada / ha</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{farm.hasRevenue ? BRL.format(farm.totalArea > 0 ? farm.totalRevenue / farm.totalArea : 0) : "—"}</div></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-sm text-muted-foreground">Lucro / ha</CardTitle></CardHeader><CardContent><div className={`text-2xl font-bold ${!farm.hasRevenue ? "" : farm.profitPerHa < 0 ? "text-destructive" : "text-primary"}`}>{farm.hasRevenue ? BRL.format(farm.profitPerHa) : "—"}</div></CardContent></Card>
        {!farm.hasRevenue && <p className="text-sm text-muted-foreground md:col-span-3">Cadastre preço e produtividade para ver estes números.</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Custo total por categoria</CardTitle></CardHeader>
          <CardContent>
            <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCategory} margin={{ bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.92 0.02 130)" />
                <XAxis dataKey="category" tick={{ fontSize: 12 }} interval={0} angle={-35} textAnchor="end" height={64} />
                <YAxis tick={{ fontSize: 12 }} width={78} tickFormatter={(v: number) => axisBRL(v)} />
                <Tooltip formatter={(v: number) => BRL.format(v)} />
                <Bar dataKey="amount" fill="oklch(0.52 0.14 145)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            </div>
            {outsideByField.size > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Fora do cálculo: {[...outsideByField.entries()].map(([id, m]) => `${farm.excluded.find((x) => x.field.id === id)?.field.name ?? "Talhão"} — ${[...m.entries()].map(([k, v]) => `${k} ${BRL.format(v)}`).join(", ")}`).join("; ")}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Lucro / ha por talhão</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ranked.map((f) => ({ name: f.field.name, lucro: Math.round(f.profitPerHa) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.92 0.02 130)" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} width={78} tickFormatter={(v: number) => axisBRL(v)} />
                <Tooltip formatter={(v: number) => BRL.format(v)} />
                <Bar dataKey="lucro" radius={[4, 4, 0, 0]}>
                  {ranked.map((f, i) => (
                    <Cell key={i} fill={f.profitPerHa < 0 ? "oklch(0.58 0.22 27)" : "oklch(0.52 0.14 145)"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{fieldsRanked.length > 1 ? "Talhão mais lucrativo" : "Seu talhão"}</CardTitle></CardHeader>
          <CardContent>
            {best ? (
              <div>
                <div className="text-xl font-bold">{best.field.name}</div>
                <p className="text-sm text-muted-foreground"><span className="capitalize">{best.field.crop}</span> · {NUM.format(best.area)} ha</p>
                <p className="mt-2 text-sm">Lucro/ha: <span className="font-medium text-primary">{BRL.format(best.profitPerHa)}</span></p>
              </div>
            ) : "—"}
          </CardContent>
        </Card>
        {fieldsRanked.length > 1 && <Card>
          <CardHeader><CardTitle>Talhão menos lucrativo</CardTitle></CardHeader>
          <CardContent>
            {worst ? (
              <div>
                <div className="text-xl font-bold">{worst.field.name}</div>
                <p className="text-sm text-muted-foreground"><span className="capitalize">{worst.field.crop}</span> · {NUM.format(worst.area)} ha</p>
                <p className={`mt-2 text-sm font-medium ${worst.profitPerHa < 0 ? "text-destructive" : ""}`}>Lucro/ha: {BRL.format(worst.profitPerHa)}</p>
              </div>
            ) : "—"}
          </CardContent>
        </Card>}
      </div>
    </div>
  );
}