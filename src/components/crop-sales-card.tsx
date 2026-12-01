import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addCropSale, deleteCropSale, listCropSales } from "@/lib/crop-sales.functions";
import { getTeamActors } from "@/lib/team.functions";
import { BRL } from "@/lib/calc";
import { toUserMessage } from "@/lib/errors";

type FieldLite = { id: string; name: string; crop: string };
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

/** Vendas de safra lançadas por você ou pela equipe. Registro à parte: não muda a receita calculada. */
export function CropSalesCard({ fields }: { fields: FieldLite[] }) {
  const qc = useQueryClient();
  const sales = useQuery({ queryKey: ["crop-sales"], queryFn: () => listCropSales() });
  const actors = useQuery({ queryKey: ["team-actors"], queryFn: () => getTeamActors(), staleTime: 60_000 });
  const who = new Map((actors.data ?? []).map((a) => [a.user_id, a.name]));
  const [open, setOpen] = useState(false);
  const [fieldId, setFieldId] = useState("");
  const [bags, setBags] = useState("");
  const [price, setPrice] = useState("");
  const [buyer, setBuyer] = useState("");
  const [date, setDate] = useState(todayIso());
  const b = num(bags), p = num(price);
  const valid = fieldId !== "" && b > 0 && p > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  const save = useMutation({
    mutationFn: () => addCropSale({ data: { field_id: fieldId, date, bags: b, price_per_bag: p, buyer: buyer || null } }),
    onSuccess: () => { toast.success("Venda lançada"); setOpen(false); setBags(""); setPrice(""); setBuyer(""); qc.invalidateQueries({ queryKey: ["crop-sales"] }); },
    onError: (e) => toast.error("Não foi possível lançar", { description: toUserMessage(e) }),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteCropSale({ data: { id } }),
    onSuccess: () => { toast.success("Venda excluída"); qc.invalidateQueries({ queryKey: ["crop-sales"] }); },
    onError: (e) => toast.error("Não foi possível excluir", { description: toUserMessage(e) }),
  });

  const list = sales.data ?? [];
  const total = list.reduce((a, s) => a + s.amount, 0);
  const bagsTotal = list.reduce((a, s) => a + s.bags, 0);
  if (!sales.isLoading && list.length === 0 && fields.length === 0) return null;

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Vendas de safra</CardTitle>
          <CardDescription>
            {list.length > 0
              ? `${bagsTotal.toLocaleString("pt-BR")} sacas vendidas · ${BRL.format(total)}. Registro das vendas; não muda a receita estimada do talhão.`
              : "Registre as sacas que você (ou seu funcionário) vendeu."}
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setOpen(true)} disabled={fields.length === 0}><Plus className="mr-1 h-4 w-4" />Lançar venda</Button>
      </CardHeader>
      {list.length > 0 && (
        <CardContent className="space-y-2">
          {list.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{s.bags.toLocaleString("pt-BR")} sacas × {BRL.format(s.price_per_bag)}{s.buyer ? ` — ${s.buyer}` : ""}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {s.date.split("-").reverse().join("/")} · {s.fields?.name ?? "—"}
                  {s.created_by && who.get(s.created_by) ? ` · lançado por ${who.get(s.created_by)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="text-sm font-semibold">{BRL.format(s.amount)}</span>
                <Button size="icon" variant="ghost" aria-label="Excluir venda" disabled={del.isPending}
                  onClick={() => { if (confirm("Excluir esta venda?")) del.mutate(s.id); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </CardContent>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Lançar venda de safra</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Talhão</Label>
              <Select value={fieldId} onValueChange={setFieldId}>
                <SelectTrigger><SelectValue placeholder="Escolha o talhão" /></SelectTrigger>
                <SelectContent>{fields.map((f) => <SelectItem key={f.id} value={f.id}>{f.name} ({f.crop})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label htmlFor="cs-bags">Sacas</Label><Input id="cs-bags" inputMode="decimal" value={bags} onChange={(e) => setBags(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="cs-price">Preço por saca (R$)</Label><Input id="cs-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label htmlFor="cs-buyer">Comprador (opcional)</Label><Input id="cs-buyer" value={buyer} maxLength={120} onChange={(e) => setBuyer(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="cs-date">Data</Label><Input id="cs-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            </div>
            {b > 0 && p > 0 && <p className="text-sm">Total: <strong>{BRL.format(Math.round(b * p * 100) / 100)}</strong></p>}
          </div>
          <DialogFooter><Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Lançando…" : "Lançar venda"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
