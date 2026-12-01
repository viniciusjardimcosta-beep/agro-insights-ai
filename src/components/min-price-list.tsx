import { BRL } from "@/lib/calc";

type Row = { field: { id: string; name: string; crop: string }; minPrice: number; price: number };

/** "Preço mínimo da saca para não ter prejuízo", por talhão (custo ÷ sacas colhidas esperadas). */
export function MinPriceList({ rows, title = "Preço mínimo da saca" }: { rows: Row[]; title?: string }) {
  const list = rows.filter((r) => r.minPrice > 0);
  if (list.length === 0) return null;
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{title}</div>
      <ul className="space-y-1 text-xs">
        {list.map((r) => {
          const ok = r.price > 0 ? r.price >= r.minPrice : null;
          return (
            <li key={r.field.id} className="flex items-baseline justify-between gap-3">
              <span className="text-muted-foreground">{r.field.name} · {r.field.crop}</span>
              <span className="text-right font-mono">
                {BRL.format(r.minPrice)}
                {ok !== null && (
                  <span className={`ml-2 font-sans ${ok ? "text-emerald-600" : "text-destructive"}`}>
                    {ok ? `preço atual ${BRL.format(r.price)}` : `abaixo: preço atual ${BRL.format(r.price)}`}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-[11px] text-muted-foreground">Custo total do talhão ÷ sacas esperadas (área × produtividade). Abaixo disso, a venda dá prejuízo.</p>
    </div>
  );
}
