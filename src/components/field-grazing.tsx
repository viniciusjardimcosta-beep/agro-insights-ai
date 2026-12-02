import { useQuery } from "@tanstack/react-query";
import { Beef } from "lucide-react";
import { listCattle } from "@/lib/cattle.functions";
import { summarizeLot, type CattleCost, type CattleLoss, type CattleSale, type Lot } from "@/lib/cattle";

const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** ILP: mostra no talhão o gado que pasta nele (lotes ligados a este talhão). Some se não há nenhum. */
export function FieldGrazing({ fieldId }: { fieldId: string }) {
  const q = useQuery({ queryKey: ["cattle"], queryFn: () => listCattle(), staleTime: 60_000, retry: false });
  const d = q.data;
  if (!d || !d.ready) return null;
  const lots = (d.lots as Lot[]).filter((l) => l.field_id === fieldId);
  if (lots.length === 0) return null;
  const costs = d.costs as CattleCost[];
  const sales = d.sales as CattleSale[];
  const losses = d.losses as CattleLoss[];
  const rows = lots
    .map((l) => ({ lot: l, s: summarizeLot(l, costs, sales, today(), losses) }))
    .filter((x) => x.s.headsLeft > 0);
  if (rows.length === 0) return null;
  return (
    <div className="mt-3 rounded-md bg-muted/50 p-2 text-sm">
      <p className="flex items-center gap-1.5 font-medium"><Beef className="h-3.5 w-3.5" /> Gado neste talhão</p>
      <ul className="mt-1 space-y-0.5 text-muted-foreground">
        {rows.map(({ lot, s }) => <li key={lot.id}>{lot.name} · {s.headsLeft} {s.headsLeft === 1 ? "cabeça" : "cabeças"}</li>)}
      </ul>
    </div>
  );
}
