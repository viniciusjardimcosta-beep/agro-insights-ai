import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { getTeamActors } from "@/lib/team.functions";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Banknote, Beef, Camera, FileSpreadsheet, Mic, Pencil, Plus, Scale, Trash2, HandCoins, HeartCrack } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  addCattleBirth, addCattleCost, addCattleLoss, addCattleSale, addCattleWeighing, assignLotsToFarm, deleteCattleCost, deleteCattleLoss, deleteCattleSale, deleteCattleWeighing, deleteLot, listCattle, saveLot,
} from "@/lib/cattle.functions";
import {
  CATTLE_COST_CATEGORIES, CATTLE_PHASES, LOSS_CAUSES, ageMonthsNow, avgArrobasPerHead, splitByHeads, breakEvenPerArroba, projectLot, totalSpent, pricePerArroba, summarizeFarm, summarizeLot, summarizeStock, offspringBySire,
  type CattleCost, type CattleLoss, type CattleSale, type Lot,
} from "@/lib/cattle";
import { parseMoney } from "@/lib/cost-import";
import { lotGmd, type Weighing } from "@/lib/cattle-weight";
import { listFields } from "@/lib/data.functions";
import { VoiceCostDialog } from "@/components/voice-cost-dialog";
import { PhotoCostDialog } from "@/components/photo-cost-dialog";
import { CostImportDialog } from "@/components/cost-import-dialog";
import { BRL, NUM } from "@/lib/calc";
import { CattleReport } from "@/components/cattle-report";
import { LotPhotos } from "@/components/lot-photos";
import { CalfIcon } from "@/components/calf-icon";
import { useFarm } from "@/lib/farm-selection";
import { cattleOfFarm } from "@/lib/farms";
import { IMPORT_NOTE_MARK } from "@/lib/cost-import";
import { createSubmitLock } from "@/lib/submit-lock";

const submitLock = createSubmitLock();
const NO_FARM = "__none";

const qCattle = queryOptions({ queryKey: ["cattle"], queryFn: () => listCattle() });
const qFieldsLite = queryOptions({ queryKey: ["fields"], queryFn: () => listFields() });

export const Route = createFileRoute("/_authenticated/pecuaria")({
  head: () => ({ meta: [{ title: "Pecuária — AgroIntel AI" }] }),
  // ?acao=novo abre o cadastro do primeiro lote direto (vem da entrada de quem cria gado).
  validateSearch: (s: Record<string, unknown>): { acao?: "novo" } => (s.acao === "novo" ? { acao: "novo" } : {}),
  component: Page,
  errorComponent: ({ error }) => <p className="text-destructive">{(error as Error).message}</p>,
});

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const headsLabel = (n: number) => `${NUM.format(n)} ${n === 1 ? "cabeça" : "cabeças"}`;
const fmtDate = (iso: string) => iso.split("-").reverse().join("/");
const PHASE_LABEL: Record<string, string> = { cria: "Cria (matrizes)", recria: "Recria", engorda: "Engorda", reprodutor: "Reprodutores (touros)" };
const SEX_LABEL: Record<string, string> = { macho: "Macho", femea: "Fêmea" };
const CAUSE_LABEL: Record<string, string> = { morte: "Morte", roubo: "Roubo", sumico: "Sumiço", outro: "Outro" };

function Page() {
  const q = useQuery(qCattle);
  // "Lançado por": só aparece nos lançamentos feitos por alguém da equipe.
  const { data: actors = [] } = useQuery({ queryKey: ["team-actors"], queryFn: () => getTeamActors(), staleTime: 60_000 });
  const actorName = new Map(actors.map((a) => [a.user_id, a.name]));
  const by = (x: { created_by?: string | null }) => (x.created_by && actorName.get(x.created_by) ? ` · lançado por ${actorName.get(x.created_by)}` : "");
  const qc = useQueryClient();
  const delLot = useServerFn(deleteLot);
  const delCost = useServerFn(deleteCattleCost);
  const assignLots = useServerFn(assignLotsToFarm);
  const delSale = useServerFn(deleteCattleSale);
  const delLoss = useServerFn(deleteCattleLoss);
  const delWeigh = useServerFn(deleteCattleWeighing);
  const fieldsQ = useQuery(qFieldsLite);
  const fieldList = ((fieldsQ.data ?? []) as { id: string; name: string; property_id?: string | null; properties?: { name?: string | null } | null }[]).map((f) => ({ id: f.id, name: f.properties?.name ? `${f.name} · ${f.properties.name}` : f.name }));
  const fieldName = new Map(fieldList.map((f) => [f.id, f.name]));

  const search = Route.useSearch();
  const [lotOpen, setLotOpen] = useState(search.acao === "novo");
  const [editing, setEditing] = useState<Lot | null>(null);
  const [costOpen, setCostOpen] = useState(false);
  const [costLot, setCostLot] = useState<string>("geral");
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleLot, setSaleLot] = useState<string>("");
  const [birthOpen, setBirthOpen] = useState(false);
  const [birthLot, setBirthLot] = useState<string>("");
  const [weighOpen, setWeighOpen] = useState(false);
  const [weighLot, setWeighLot] = useState<string>("");
  const [lossOpen, setLossOpen] = useState(false);
  const [lossLot, setLossLot] = useState<string>("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const data = q.data;
  const farmSel = useFarm();
  const { lots, costs, sales, losses } = cattleOfFarm(
    { lots: (data?.lots ?? []) as Lot[], costs: (data?.costs ?? []) as CattleCost[], sales: (data?.sales ?? []) as CattleSale[], losses: (data?.losses ?? []) as CattleLoss[] },
    farmSel.selected?.id ?? null,
  );
  const lotsWithoutFarm = farmSel.farms.length >= 2 ? ((data?.lots ?? []) as Lot[]).filter((l) => !l.property_id).length : 0;
  const spent = totalSpent(lots, costs);
  const generalNoFarm = farmSel.selected
    ? ((data?.costs ?? []) as (CattleCost & { property_id?: string | null })[]).filter((c) => c.lot_id === null && !c.property_id).reduce((a, c) => a + Number(c.amount), 0)
    : 0;
  const generalCostsCard = costs.some((c) => c.lot_id === null) ? (
    <Card>
      <CardContent className="space-y-2 p-4">
        <h2 className="font-semibold">Custos que não são de lote (cerca, trator, roçada…)</h2>
        <ul className="space-y-1.5 text-sm">
          {costs.filter((c) => c.lot_id === null).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2">
              <span>{fmtDate(c.date)} · {c.category}{c.description ? ` · ${c.description}` : ""}{c.notes?.includes(IMPORT_NOTE_MARK) ? " · importado de planilha" : ""}{c.notes?.includes("Lido de foto") ? " · lido de foto" : ""}{by(c)}</span>
              <span className="flex items-center gap-1">{BRL.format(Number(c.amount))}
                <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Excluir custo" onClick={() => { if (confirm("Excluir este custo?")) run(() => delCost({ data: { id: c.id } }), "Custo excluído"); }}><Trash2 className="h-3.5 w-3.5" /></Button>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  ) : null;
  const lossesReady = data?.lossesReady ?? false;
  const weighingsReady = (data as { weighingsReady?: boolean } | undefined)?.weighingsReady ?? false;
  const lotIdSet = new Set(lots.map((l) => l.id));
  const weighings = (((data as { weighings?: Weighing[] } | undefined)?.weighings ?? []) as Weighing[]).filter((w) => lotIdSet.has(w.lot_id));
  const today = todayIso();
  const stock = useMemo(() => summarizeStock(lots, costs, sales, today, losses), [lots, costs, sales, today, losses]);
  const sires = useMemo(() => offspringBySire(lots, costs, sales, today, losses), [lots, costs, sales, today, losses]);
  const farm = useMemo(() => summarizeFarm(lots, costs, sales, today, losses), [lots, costs, sales, today, losses]);
  const activeLots = lots.filter((l) => summarizeLot(l, costs, sales, today, losses).headsLeft > 0);

  async function refresh() { await qc.invalidateQueries({ queryKey: ["cattle"] }); }
  async function run(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); await refresh(); toast.success(ok); } catch (e) { toast.error((e as Error).message); }
  }

  if (q.isLoading) return <p className="text-muted-foreground">Carregando...</p>;
  if (q.error) return <p className="text-destructive">{(q.error as Error).message}</p>;
  if (data && !data.ready) {
    return (
      <Card className="border-dashed">
        <CardContent className="space-y-2 py-10 text-center">
          <p className="text-lg font-semibold">A pecuária está sendo preparada</p>
          <p className="text-sm text-muted-foreground">Esta parte ainda não está liberada para a sua conta. Assim que estiver, ela aparece aqui.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Pecuária</h1>
          <p className="text-sm text-muted-foreground">Recria e engorda: cadastre o lote, lance os custos e registre a venda. O app mostra o resultado e o custo por arroba.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
          <Button className="col-span-2 font-semibold md:col-span-1" variant={lots.length === 0 ? "default" : "outline"} onClick={() => { setEditing(null); setLotOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" />Novo lote
          </Button>
          <Button className="col-span-2 font-semibold md:col-span-1" variant={lots.length === 0 ? "outline" : "default"} onClick={() => setVoiceOpen(true)}>
            <Mic className="mr-2 h-4 w-4" />Falar custo
          </Button>
          <Button variant="outline" onClick={() => setPhotoOpen(true)}>
            <Camera className="mr-2 h-4 w-4" />Foto do caderno
          </Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />Importar planilha
          </Button>
          <Button variant="outline" onClick={() => { setCostLot(activeLots[0]?.id ?? "geral"); setCostOpen(true); }}>
            <Banknote className="mr-2 h-4 w-4" />Digitar custo
          </Button>
          {activeLots.some((l) => l.phase === "cria") && (
            <Button variant="outline" onClick={() => { setBirthLot(activeLots.find((l) => l.phase === "cria")?.id ?? ""); setBirthOpen(true); }}>
              <CalfIcon className="mr-2 h-4 w-4" />Nascimento
            </Button>
          )}
          <Button variant="outline" disabled={activeLots.length === 0} onClick={() => { setSaleLot(activeLots[0]?.id ?? ""); setSaleOpen(true); }}>
            <HandCoins className="mr-2 h-4 w-4" />Registrar venda
          </Button>
        </div>
      </div>

      {lotsWithoutFarm > 0 && (
        <div className="space-y-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          <p>
            {lotsWithoutFarm === 1 ? "1 lote ainda não tem fazenda" : `${lotsWithoutFarm} lotes ainda não têm fazenda`}: ele só aparece em “Todas as fazendas”. Ligue à fazenda certa com um toque:
          </p>
          <div className="flex flex-wrap gap-2">
            {farmSel.farms.map((f) => (
              <Button key={f.id} size="sm" variant="outline" className="h-11" onClick={() => run(async () => { const r = await assignLots({ data: { property_id: f.id } }); toast.info(`${r.count} ${r.count === 1 ? "lote ligado" : "lotes ligados"} à ${f.name}`); }, "Pronto")}>
                Ligar à {f.name}
              </Button>
            ))}
          </div>
          <p className="text-xs">Para um lote só, toque em editar nele e escolha a fazenda.</p>
        </div>
      )}
      {farmSel.selected && (
        <p className="text-sm text-muted-foreground">
          Mostrando só os lotes de <b>{farmSel.selected.name}</b>. Os custos gerais (cerca, trator, roçada...) aparecem aqui só se foram lançados nesta fazenda.{generalNoFarm > 0 ? ` Há ${BRL.format(generalNoFarm)} em custos gerais sem fazenda: para vê-los, escolha “Todas as fazendas” no topo.` : ""}
        </p>
      )}

      {lots.length === 0 ? (
        <>
        <Card className="border-dashed border-primary/40 bg-primary/5">
          <CardContent className="space-y-4 py-10 text-center">
            <Beef className="mx-auto h-8 w-8 text-primary" />
            <p className="text-lg font-semibold">Cadastre o seu primeiro lote</p>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              Um lote é o grupo de animais que você comprou junto. Informe quantas cabeças, a data e o valor pago. Depois é só lançar os custos e, na hora da venda, o valor.
            </p>
            <Button size="lg" className="font-semibold" onClick={() => { setEditing(null); setLotOpen(true); }}>
              <Plus className="mr-2 h-5 w-5" />Novo lote
            </Button>
          </CardContent>
        </Card>
        {generalCostsCard}
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Na fazenda agora" value={headsLabel(farm.activeHeads)} hint={`${BRL.format(farm.investedInActive)} investidos nelas`} />
            <Stat label="Vendido" value={BRL.format(farm.soldAmount)} />
            <Stat label="Resultado dos lotes encerrados" value={farm.lotsResult < 0 ? `prejuízo de ${BRL.format(Math.abs(farm.lotsResult))}` : BRL.format(farm.lotsResult)} tone={farm.lotsResult} hint={farm.openSalesResult !== 0 ? `Vendas parciais de lotes abertos: ${farm.openSalesResult < 0 ? "prejuízo de " : ""}${BRL.format(Math.abs(farm.openSalesResult))}` : undefined} />
            <Stat label="Total que já saiu de dinheiro" value={BRL.format(spent.total)} hint="Compras + custos dos lotes + custos gerais" />
            <Stat label="Custos que não são de lote" value={BRL.format(farm.generalCosts)} hint={farmSel.selected && generalNoFarm > 0 && farm.generalCosts === 0 ? "Os custos gerais estão sem fazenda: veja em “Todas as fazendas”" : farm.generalCosts > 0 ? `Cerca, trator… Resultado depois deles: ${farm.resultAfterGeneral < 0 ? "prejuízo de " : ""}${BRL.format(Math.abs(farm.resultAfterGeneral))}` : "Cerca, trator, roçada... Os custos de cada lote ficam dentro do lote"} />
          </div>

          {activeLots.length > 0 && (
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">Rebanho na fazenda</h2>
                  <span className="text-sm text-muted-foreground">{headsLabel(farm.activeHeads)} em {activeLots.length} {activeLots.length === 1 ? "lote" : "lotes"}</span>
                </div>
                <ul className="divide-y text-sm">
                  {activeLots.map((l) => {
                    const left = summarizeLot(l, costs, sales, today, losses).headsLeft;
                    const age = ageMonthsNow(l, today);
                    const detail = [l.sex ? SEX_LABEL[l.sex] : null, age !== null ? `${age} ${age === 1 ? "mês" : "meses"}` : null].filter(Boolean).join(" · ");
                    return (
                      <li key={l.id} className="flex items-baseline justify-between gap-3 py-1.5">
                        <span className="min-w-0">
                          <span className="font-medium">{l.name}</span>
                          <span className="block text-xs text-muted-foreground">{PHASE_LABEL[l.phase] ?? l.phase} · {detail || "sem sexo nem idade"}</span>
                        </span>
                        <span className="shrink-0 font-medium">{headsLabel(left)}</span>
                      </li>
                    );
                  })}
                </ul>
                {!stock.detailed && <p className="text-xs text-muted-foreground">Quer ver o estoque por idade e sexo? Toque no lápis do lote e abra “Mais detalhes”.</p>}
              </CardContent>
            </Card>
          )}

          {stock.detailed && (
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">Estoque por idade e sexo</h2>
                  <span className="text-sm text-muted-foreground">
                    {NUM.format(stock.total)} cab.{stock.matrizes > 0 ? ` · ${NUM.format(stock.matrizes)} matrizes` : ""}{stock.reprodutores > 0 ? ` · ${NUM.format(stock.reprodutores)} touros` : ""}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3 font-medium">Faixa</th><th className="px-2 text-right font-medium">Machos</th><th className="px-2 text-right font-medium">Fêmeas</th><th className="pl-2 text-right font-medium">Total</th></tr></thead>
                    <tbody>
                      {stock.rows.filter((r) => r.total > 0 || r.key !== "sem-idade").map((r) => (
                        <tr key={r.key} className="border-t">
                          <td className="py-1.5 pr-3">{r.label}</td>
                          <td className="px-2 text-right">{NUM.format(r.macho)}</td>
                          <td className="px-2 text-right">{NUM.format(r.femea)}</td>
                          <td className="pl-2 text-right font-medium">{NUM.format(r.total)}{r.semSexo > 0 ? <span className="font-normal text-muted-foreground"> ({r.semSexo} sem sexo)</span> : null}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">A faixa de idade se atualiza sozinha com o passar do tempo.</p>
              </CardContent>
            </Card>
          )}

          {sires.some((g) => g.femeas > 0) && (
            <Card>
              <CardContent className="space-y-2 p-4">
                <h2 className="font-semibold">Cuidado na cobertura</h2>
                <p className="text-xs text-muted-foreground">Filhas de cada touro que ainda estão na fazenda. Não use o pai para cobrir as filhas.</p>
                <ul className="space-y-1 text-sm">
                  {sires.filter((g) => g.femeas > 0).map((g) => (
                    <li key={g.sire}><span className="font-medium">{g.sire}</span>: {NUM.format(g.femeas)} {g.femeas === 1 ? "filha" : "filhas"}{g.machos > 0 ? ` · ${NUM.format(g.machos)} ${g.machos === 1 ? "filho" : "filhos"}` : ""}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <div className="space-y-4">
            {lots.map((lot) => {
              const s = summarizeLot(lot, costs, sales, today, losses);
              const lotCosts = costs.filter((c) => c.lot_id === lot.id);
              const lotSales = sales.filter((x) => x.lot_id === lot.id);
              const lotLosses = losses.filter((x) => x.lot_id === lot.id);
              const lotWeighs = weighings.filter((x) => x.lot_id === lot.id);
              // Todas as cabeças morreram e nenhuma foi vendida: lote encerrado por perda total, não "Vendido".
              const totalLoss = s.headsLost >= lot.head_count && s.headsSold === 0;
              return (
                <Card key={lot.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold">{lot.name}</h2>
                          <Badge variant="outline">{PHASE_LABEL[lot.phase] ?? lot.phase}</Badge>
                          {lot.born_here && <Badge variant="outline">Nascido aqui{lot.sire_name ? ` · Pai: ${lot.sire_name}` : ""}</Badge>}
                          {lot.sex && <Badge variant="outline">{SEX_LABEL[lot.sex]}{ageMonthsNow(lot, today) !== null ? ` · ${ageMonthsNow(lot, today)} ${ageMonthsNow(lot, today) === 1 ? "mês" : "meses"}` : ""}</Badge>}
                          {lot.field_id && !s.fullySold && fieldName.get(lot.field_id) && <Badge variant="outline">Pasto: {fieldName.get(lot.field_id)}</Badge>}
                          <Badge variant={s.fullySold ? "secondary" : "default"}>{totalLoss ? "Encerrado (perda total)" : s.fullySold ? "Vendido" : "Na fazenda"}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {s.headsSold > 0 || s.headsLost > 0 ? `${headsLabel(s.headsLeft)} agora (entraram ${lot.head_count}${s.headsSold > 0 ? `, ${s.headsSold} vendida${s.headsSold > 1 ? "s" : ""}` : ""}${s.headsLost > 0 ? `, ${s.headsLost} baixa${s.headsLost > 1 ? "s" : ""}` : ""})` : headsLabel(lot.head_count)} · entrada {fmtDate(lot.entry_date)}
                          {lot.entry_avg_weight_kg ? ` · ${NUM.format(Number(lot.entry_avg_weight_kg))} kg em média` : ""} · {s.days} dias
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Editar lote" onClick={() => { setEditing(lot); setLotOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Excluir lote" onClick={() => {
                          if (confirm(`Excluir o lote "${lot.name}" com todos os custos e vendas dele? Isso não pode ser desfeito.`)) run(() => delLot({ data: { id: lot.id } }), "Lote excluído");
                        }}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </div>

                    <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      <Line label="Investido (compra + custos)" value={BRL.format(s.invested)} />
                      {!totalLoss && (s.headsSold > 0 && s.headsLeft > 0
                        ? <Line label={`Custo que sobra nas ${s.headsLeft} cabeças`} value={`${BRL.format(s.investedLeft)} (${BRL.format(s.costPerHead)} por cabeça)`} />
                        : <Line label="Custo por cabeça" value={BRL.format(s.costPerHead)} />)}
                      {s.headsSold > 0 && <Line label={`Vendido (${s.headsSold} cab.)`} value={BRL.format(s.soldAmount)} />}
                      {s.pricePerArroba !== null && <Line label="Preço médio da arroba" value={BRL.format(s.pricePerArroba)} />}
                      {s.costPerArroba !== null && <Line label="Custo por arroba vendida" value={BRL.format(s.costPerArroba)} />}
                      {s.result !== null && (
                        <Line
                          label={totalLoss ? "Prejuízo do lote" : s.fullySold ? "Resultado do lote" : "Resultado das cabeças vendidas"}
                          value={`${BRL.format(totalLoss ? Math.abs(s.result) : s.result)}${s.marginPct !== null ? ` · margem ${NUM.format(s.marginPct)}%` : ""}${s.returnPct !== null ? ` · ${s.returnPct >= 0 ? "+" : "−"}${NUM.format(Math.abs(s.returnPct))}% sobre o investido` : ""}`}
                          tone={s.result}
                        />
                      )}
                    </div>
                    {s.result === null && s.headsLeft > 0 && (
                      <p className="text-sm text-muted-foreground">Lucro: ainda não dá para calcular, porque este lote não teve venda. Para ter uma ideia, use a simulação abaixo.</p>
                    )}

                    <p className="text-sm text-muted-foreground">
                      Compra: {fmtDate(lot.entry_date)} · {BRL.format(Number(lot.purchase_amount))} ({BRL.format(Number(lot.purchase_amount) / Math.max(1, lot.head_count))} por cabeça)
                      {lot.entry_avg_weight_kg ? ` · ${NUM.format(Number(lot.entry_avg_weight_kg))} kg em média` : ""}
                    </p>

                    {weighingsReady && gmdLine(lot, weighings, today, s.headsLeft > 0)}

                    {!s.fullySold && <LotPhotos lotId={lot.id} />}

                    {s.headsSold > 0 && s.arrobasSold === null && (
                      <p className="text-xs text-muted-foreground">Informe as arrobas na venda para ver o preço da arroba e o custo por arroba.</p>
                    )}

                    {s.headsLeft > 0 && <BreakEven summary={s} defaultArrobas={avgArrobasPerHead(lot.id, sales)} />}

                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setCostLot(lot.id); setCostOpen(true); }}><Banknote className="mr-1.5 h-4 w-4" />Custo</Button>
                      {s.headsLeft > 0 && (
                        <Button size="sm" variant="outline" onClick={() => { setSaleLot(lot.id); setSaleOpen(true); }}><HandCoins className="mr-1.5 h-4 w-4" />Venda</Button>
                      )}
                      {s.headsLeft > 0 && lot.phase === "cria" && (
                        <Button size="sm" variant="outline" onClick={() => { setBirthLot(lot.id); setBirthOpen(true); }}><CalfIcon className="mr-1.5 h-4 w-4" />Nascimento</Button>
                      )}
                      {s.headsLeft > 0 && weighingsReady && (
                        <Button size="sm" variant="outline" onClick={() => { setWeighLot(lot.id); setWeighOpen(true); }}><Scale className="mr-1.5 h-4 w-4" />Pesagem</Button>
                      )}
                      {s.headsLeft > 0 && lossesReady && (
                        <Button size="sm" variant="outline" onClick={() => { setLossLot(lot.id); setLossOpen(true); }}><HeartCrack className="mr-1.5 h-4 w-4" />Baixa</Button>
                      )}
                    </div>

                    {(lotCosts.length > 0 || lotSales.length > 0 || lotLosses.length > 0 || lotWeighs.length > 0) && (
                      <details className="rounded-md border bg-muted/30 p-3 text-sm">
                        <summary className="cursor-pointer font-medium">Lançamentos ({lotCosts.length} custos, {lotSales.length} vendas{lotLosses.length > 0 ? `, ${lotLosses.length} ${lotLosses.length === 1 ? "baixa" : "baixas"}` : ""}{lotWeighs.length > 0 ? `, ${lotWeighs.length} ${lotWeighs.length === 1 ? "pesagem" : "pesagens"}` : ""})</summary>
                        <ul className="mt-2 space-y-1.5">
                          {lotWeighs.map((x) => (
                            <li key={x.id} className="flex items-center justify-between gap-2">
                              <span>{fmtDate(x.date)} · Pesagem: {NUM.format(Number(x.avg_weight_kg))} kg em média{x.notes ? ` · ${x.notes}` : ""}</span>
                              <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Excluir pesagem" onClick={() => { if (confirm("Excluir esta pesagem?")) run(() => delWeigh({ data: { id: x.id } }), "Pesagem excluída"); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </li>
                          ))}
                          {lotLosses.map((x) => (
                            <li key={x.id} className="flex items-center justify-between gap-2">
                              <span>{fmtDate(x.date)} · Baixa de {x.head_count} cab.{x.cause ? ` · ${CAUSE_LABEL[x.cause] ?? x.cause}` : ""}{x.notes ? ` · ${x.notes}` : ""}{by(x)}</span>
                              <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Excluir baixa" onClick={() => { if (confirm("Excluir esta baixa?")) run(() => delLoss({ data: { id: x.id } }), "Baixa excluída"); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </li>
                          ))}
                          {lotSales.map((x) => (
                            <li key={x.id} className="flex items-center justify-between gap-2">
                              <span>{fmtDate(x.date)} · Venda de {x.head_count} cab.{x.arrobas ? ` · ${NUM.format(Number(x.arrobas))} @` : ""}{by(x)}</span>
                              <span className="flex items-center gap-1 font-medium">{BRL.format(Number(x.amount))}
                                <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Excluir venda" onClick={() => { if (confirm("Excluir esta venda?")) run(() => delSale({ data: { id: x.id } }), "Venda excluída"); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                              </span>
                            </li>
                          ))}
                          {lotCosts.map((c) => (
                            <li key={c.id} className="flex items-center justify-between gap-2">
                              <span>{fmtDate(c.date)} · {c.category}{c.description ? ` · ${c.description}` : ""}{c.notes?.includes(IMPORT_NOTE_MARK) ? " · importado de planilha" : ""}{c.notes?.includes("Lido de foto") ? " · lido de foto" : ""}{by(c)}</span>
                              <span className="flex items-center gap-1">{BRL.format(Number(c.amount))}
                                <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Excluir custo" onClick={() => { if (confirm("Excluir este custo?")) run(() => delCost({ data: { id: c.id } }), "Custo excluído"); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {generalCostsCard}
          <CattleReport lots={lots} costs={costs} sales={sales} losses={losses} today={today} farmName={farmSel.selected?.name ?? "Todas as fazendas"} />
        </>
      )}

      <VoiceCostDialog open={voiceOpen} onOpenChange={setVoiceOpen} fields={lots.map((l) => ({ id: l.id, name: l.name }))} cattle />
      <CostImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        fields={lots.map((l) => ({ id: l.id, name: l.name }))}
        costs={costs.map((c) => ({ field_id: c.lot_id ?? "geral", date: c.date, category: c.category, amount: c.amount }))}
        cattle={{ farmId: farmSel.selected?.id ?? null }}
      />
      <PhotoCostDialog
        open={photoOpen}
        onOpenChange={setPhotoOpen}
        fields={lots.map((l) => ({ id: l.id, name: l.name }))}
        costs={costs.map((c) => ({ field_id: c.lot_id ?? "geral", date: c.date, category: c.category, amount: c.amount }))}
        cattle
      />
      <LotDialog open={lotOpen} onOpenChange={setLotOpen} lot={editing} onSaved={refresh} farms={farmSel.farms} defaultFarmId={farmSel.selected?.id ?? ""} fields={fieldList} />
      <WeighDialog open={weighOpen} onOpenChange={setWeighOpen} lots={activeLots} initialLot={weighLot} onSaved={refresh} />
      <CostDialog open={costOpen} onOpenChange={setCostOpen} lots={lots} initialLot={costLot} onSaved={refresh} farms={farmSel.farms} defaultFarmId={farmSel.selected?.id ?? ""} />
      <SaleDialog open={saleOpen} onOpenChange={setSaleOpen} lots={activeLots} costs={costs} sales={sales} losses={losses} initialLot={saleLot} onSaved={refresh} />
      <BirthDialog open={birthOpen} onOpenChange={setBirthOpen} dams={activeLots.filter((l) => l.phase === "cria")} sires={[...new Set([...lots.filter((l) => l.phase === "reprodutor").map((l) => l.name), ...lots.map((l) => l.sire_name ?? "").filter(Boolean)])]} initialLot={birthLot} onSaved={refresh} />
      <LossDialog open={lossOpen} onOpenChange={setLossOpen} lots={activeLots} costs={costs} sales={sales} losses={losses} initialLot={lossLot} onSaved={refresh} />
    </div>
  );
}

function gmdLine(lot: Lot, weighings: Weighing[], today: string, active: boolean) {
  const g = lotGmd(lot, weighings, today);
  if (!g) return active ? <p className="text-sm text-muted-foreground">Peso: ainda não há peso. Registre uma pesagem para acompanhar o ganho por dia.</p> : null;
  const kgDay = (n: number) => `${NUM.format(n)} kg/dia`;
  return (
    <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <Line label={`Último peso (${fmtDate(g.lastDate)})`} value={`${NUM.format(g.lastKg)} kg em média`} />
      {g.total !== null && <Line label={`Ganho por dia, em ${g.totalDays} dias`} value={`${kgDay(g.total)}${g.gainKg !== null ? ` · +${NUM.format(g.gainKg)} kg` : ""}`} tone={g.total} />}
      {g.recent !== null && g.recentDays !== g.totalDays && <Line label={`Ganho por dia, últimos ${g.recentDays} dias`} value={kgDay(g.recent)} tone={g.recent} />}
      {g.total === null && active && <p className="text-xs text-muted-foreground sm:col-span-2">Com mais uma pesagem em outra data, o app calcula o ganho por dia.</p>}
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: number }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-xl font-bold ${tone === undefined ? "" : tone >= 0 ? "text-primary" : "text-destructive"}`}>{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function Line({ label, value, tone }: { label: string; value: string; tone?: number }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`font-medium ${tone === undefined ? "" : tone >= 0 ? "text-primary" : "text-destructive"}`}>{value}</p>
    </div>
  );
}

// ---------------------------------------------------------------- lote
function LotDialog({ open, onOpenChange, lot, onSaved, farms, defaultFarmId, fields }: { open: boolean; onOpenChange: (v: boolean) => void; lot: Lot | null; onSaved: () => Promise<void>; farms: { id: string; name: string }[]; defaultFarmId: string; fields: { id: string; name: string }[] }) {
  const save = useServerFn(saveLot);
  const [name, setName] = useState("");
  const [phase, setPhase] = useState<string>("engorda");
  const [heads, setHeads] = useState("");
  const [entry, setEntry] = useState(todayIso());
  const [weight, setWeight] = useState("");
  const [paid, setPaid] = useState("");
  const [sex, setSex] = useState<string>("");
  const [ageM, setAgeM] = useState("");
  const [farmId, setFarmId] = useState("");
  const [fieldId, setFieldId] = useState(NO_FARM);
  // Vários grupos (sexo + idade + quantidade) de uma vez; cada grupo vira um lote. Só para lote novo.
  const [groups, setGroups] = useState<{ sex: string; age: string; heads: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // Preenche o formulário ao abrir (novo ou edição).
  const key = open ? (lot?.id ?? "novo") : null;
  if (key !== seed) {
    setSeed(key);
    setTouched(false);
    if (open) {
      setName(lot?.name ?? "");
      setPhase(lot?.phase ?? "engorda");
      setHeads(lot ? String(lot.head_count) : "");
      setEntry(lot?.entry_date ?? todayIso());
      setWeight(lot?.entry_avg_weight_kg ? String(lot.entry_avg_weight_kg).replace(".", ",") : "");
      setPaid(lot ? String(lot.purchase_amount).replace(".", ",") : "");
      setSex(lot?.sex ?? "");
      setFarmId(lot ? (lot.property_id ?? NO_FARM) : defaultFarmId);
      setFieldId(lot?.field_id ?? NO_FARM);
      setGroups([]);
      setAgeM(lot?.entry_age_months !== null && lot?.entry_age_months !== undefined ? String(lot.entry_age_months) : "");
    }
  }

  const useGroups = !lot && groups.length > 0;
  const groupHeads = groups.map((g) => Number.parseInt(g.heads, 10) || 0);
  const headsN = useGroups ? groupHeads.reduce((a, b) => a + b, 0) : Number.parseInt(heads, 10);
  const paidN = parseMoney(paid);
  const weightN = weight.trim() === "" ? null : parseMoney(weight);
  const valid = name.trim() !== "" && headsN > 0 && (!useGroups || groupHeads.every((h) => h > 0)) && paidN !== null && /^\d{4}-\d{2}-\d{2}$/.test(entry) && (weight.trim() === "" || (weightN !== null && weightN > 0)) && !(farms.length >= 2 && farmId === "");

  // Só envia sexo/idade se o produtor mexeu nesses campos (ou se o lote já tinha): o modo simples não muda nada.
  function detailFields() {
    const hadDetail = lot?.sex != null || lot?.entry_age_months != null;
    if (sex === "" && ageM === "" && !hadDetail) return {};
    return { sex: sex === "macho" || sex === "femea" ? sex : null, entry_age_months: ageM === "" ? null : Math.min(360, Number.parseInt(ageM, 10)) } as const;
  }

  // Só manda a fazenda quando a pessoa tem mais de uma (senão o lote segue como sempre foi).
  function farmField() {
    if (farms.length >= 2) return { property_id: farmId && farmId !== NO_FARM ? farmId : null };
    // Uma fazenda só: o lote nasce nela (assim continua dela quando vier a segunda).
    if (farms.length === 1 && !lot && (farms[0] as { activity?: string | null }).activity !== "plantio") return { property_id: farms[0].id };
    return {};
  }

  // ILP: só manda o talhão quando há talhões, ou quando o lote já tinha um (para poder tirar).
  function fieldField() {
    if (fields.length === 0 && !lot?.field_id) return {};
    return { field_id: fieldId && fieldId !== NO_FARM ? fieldId : null };
  }

  // O que falta, dito embaixo de cada campo quando a pessoa toca em "Salvar lote".
  const missing = {
    farm: farms.length >= 2 && farmId === "" ? "Escolha a fazenda do lote" : null,
    name: name.trim() === "" ? "Informe o nome do lote" : null,
    heads: useGroups ? (groupHeads.every((h) => h > 0) ? null : "Informe as cabeças de cada grupo") : !(headsN > 0) ? "Informe quantas cabeças" : null,
    entry: /^\d{4}-\d{2}-\d{2}$/.test(entry) ? null : "Informe a data de entrada",
    weight: weight.trim() === "" || (weightN !== null && weightN > 0) ? null : "Peso inválido: use só números, ou deixe em branco",
    paid: paidN === null ? "Informe o valor pago no lote" : null,
  };

  async function submit() {
    if (!valid || paidN === null) { setTouched(true); return; }
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      if (useGroups) {
        const amounts = splitByHeads(paidN, groupHeads);
        for (let i = 0; i < groups.length; i++) {
          const g = groups[i];
          const sx = g.sex === "macho" || g.sex === "femea" ? g.sex : null;
          const ag = g.age === "" ? null : Math.min(360, Number.parseInt(g.age, 10));
          const label = [sx ? SEX_LABEL[sx] : null, ag !== null ? `${ag} ${ag === 1 ? "mês" : "meses"}` : null].filter(Boolean).join(" ");
          await save({ data: { name: label ? `${name.trim()} – ${label}` : name.trim(), phase: phase as (typeof CATTLE_PHASES)[number], head_count: groupHeads[i], entry_date: entry, entry_avg_weight_kg: weightN, purchase_amount: amounts[i], sex: sx, entry_age_months: ag, ...farmField(), ...fieldField() } });
        }
        await onSaved();
        toast.success(`${groups.length} lotes cadastrados`);
        onOpenChange(false);
        return;
      }
      await save({ data: { id: lot?.id, name: name.trim(), phase: phase as (typeof CATTLE_PHASES)[number], head_count: headsN, entry_date: entry, entry_avg_weight_kg: weightN, purchase_amount: paidN, ...detailFields(), ...farmField(), ...fieldField() } });
      await onSaved();
      toast.success(lot ? "Lote atualizado" : "Lote cadastrado");
      onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { submitLock.release(); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lot ? "Editar lote" : "Novo lote"}</DialogTitle>
          <DialogDescription>O grupo de animais que você comprou junto.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label htmlFor="lot-name">Nome do lote</Label><Input id="lot-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Garrotes de março" autoComplete="off" />{touched && missing.name && <p className="mt-1 text-xs text-destructive">{missing.name}</p>}</div>
          {farms.length === 1 && (lot ? lot.property_id === farms[0].id : !!farmField().property_id) && (
            <p className="text-sm text-muted-foreground">Fazenda: <b>{farms[0].name}</b></p>
          )}
          {farms.length >= 2 && (
            <div>
              <Label>Fazenda</Label>
              <Select value={farmId} onValueChange={setFarmId}>
                <SelectTrigger><SelectValue placeholder="Escolha a fazenda" /></SelectTrigger>
                <SelectContent>
                  {farms.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
                  <SelectItem value={NO_FARM}>Sem fazenda definida</SelectItem>
                </SelectContent>
              </Select>
              {touched && missing.farm && <p className="mt-1 text-xs text-destructive">{missing.farm}</p>}
            </div>
          )}
          {fields.length > 0 && (
            <div>
              <Label>Talhão do pasto (lavoura-pecuária), se for o caso</Label>
              <Select value={fieldId} onValueChange={setFieldId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_FARM}>Nenhum</SelectItem>
                  {fields.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Fase</Label>
              <Select value={phase} onValueChange={setPhase}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CATTLE_PHASES.map((p) => <SelectItem key={p} value={p}>{PHASE_LABEL[p]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label htmlFor="lot-heads">Cabeças</Label><Input id="lot-heads" inputMode="numeric" value={useGroups ? String(headsN) : heads} disabled={useGroups} onChange={(e) => setHeads(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 50" />{touched && missing.heads && <p className="mt-1 text-xs text-destructive">{missing.heads}</p>}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="lot-date">Data de entrada</Label><Input id="lot-date" type="date" value={entry} max={todayIso()} onChange={(e) => setEntry(e.target.value)} />{touched && missing.entry && <p className="mt-1 text-xs text-destructive">{missing.entry}</p>}</div>
            <div><Label htmlFor="lot-weight">Peso médio (kg), se souber</Label><Input id="lot-weight" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Ex.: 300" />{touched && missing.weight && <p className="mt-1 text-xs text-destructive">{missing.weight}</p>}</div>
          </div>
          <div><Label htmlFor="lot-paid">Valor total pago no lote (R$)</Label><Input id="lot-paid" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="Ex.: 150.000" />{touched && missing.paid && <p className="mt-1 text-xs text-destructive">{missing.paid}</p>}</div>
          <details className="rounded-md border p-3" open={sex !== "" || ageM !== "" || groups.length > 0}>
            <summary className="cursor-pointer text-sm font-medium">Mais detalhes (opcional)</summary>
            <p className="mt-2 text-xs text-muted-foreground">Informe sexo e idade para ver o estoque por faixa de idade. Se não quiser, deixe em branco: nada muda.</p>
            {!useGroups && <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <Label>Sexo</Label>
                <Select value={sex === "" ? "nenhum" : sex} onValueChange={(v) => setSex(v === "nenhum" ? "" : v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nenhum">Não informar</SelectItem>
                    <SelectItem value="macho">Macho</SelectItem>
                    <SelectItem value="femea">Fêmea</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label htmlFor="lot-age">Idade na entrada (meses)</Label><Input id="lot-age" inputMode="numeric" value={ageM} onChange={(e) => setAgeM(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Ex.: 10" /></div>
            </div>}
            {!lot && (
              <div className="mt-3 space-y-2">
                {useGroups && <p className="text-xs text-muted-foreground">Lote com animais diferentes? Informe cada grupo. O valor pago é dividido pelas cabeças e cada grupo vira um lote.</p>}
                {groups.map((g, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                    <div>
                      <Label className="text-xs">Sexo</Label>
                      <Select value={g.sex === "" ? "nenhum" : g.sex} onValueChange={(v) => setGroups(groups.map((x, j) => j === i ? { ...x, sex: v === "nenhum" ? "" : v } : x))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="nenhum">—</SelectItem>
                          <SelectItem value="macho">Macho</SelectItem>
                          <SelectItem value="femea">Fêmea</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div><Label className="text-xs">Idade (meses)</Label><Input inputMode="numeric" value={g.age} onChange={(e) => setGroups(groups.map((x, j) => j === i ? { ...x, age: e.target.value.replace(/\D/g, "").slice(0, 3) } : x))} placeholder="10" /></div>
                    <div><Label className="text-xs">Cabeças</Label><Input inputMode="numeric" value={g.heads} onChange={(e) => setGroups(groups.map((x, j) => j === i ? { ...x, heads: e.target.value.replace(/\D/g, "") } : x))} placeholder="20" /></div>
                    <Button type="button" size="icon" variant="ghost" aria-label="Remover grupo" onClick={() => setGroups(groups.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button type="button" size="sm" variant="outline" onClick={() => setGroups([...groups, { sex: sex, age: ageM, heads: "" }, ...(groups.length === 0 ? [{ sex: "", age: "", heads: "" }] : [])])}>
                  <Plus className="mr-1.5 h-4 w-4" />{groups.length === 0 ? "Tenho animais de sexos/idades diferentes" : "Adicionar grupo"}
                </Button>
              </div>
            )}
          </details>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="font-semibold" disabled={busy} onClick={submit}>{busy ? "Salvando…" : "Salvar lote"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- custo
function CostDialog({ open, onOpenChange, lots, initialLot, onSaved, farms, defaultFarmId }: { open: boolean; onOpenChange: (v: boolean) => void; lots: Lot[]; initialLot: string; onSaved: () => Promise<void>; farms: { id: string; name: string }[]; defaultFarmId: string }) {
  const add = useServerFn(addCattleCost);
  const [target, setTarget] = useState("geral");
  const [category, setCategory] = useState<string>(CATTLE_COST_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(false);
  const [farmId, setFarmId] = useState("");

  if (open !== seed) {
    setSeed(open);
    if (open) { setFarmId(defaultFarmId || (farms.length === 1 ? farms[0].id : "")); setTarget(initialLot); setAmount(""); setDate(todayIso()); setDesc(""); }
  }

  const n = parseMoney(amount);
  const valid = n !== null && n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  async function submit(again: boolean) {
    if (!valid || n === null) return;
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      await add({ data: { lot_id: target === "geral" ? null : target, property_id: target === "geral" && farmId ? farmId : null, category, amount: n, date, description: desc.trim() || null } });
      await onSaved();
      toast.success("Custo lançado");
      if (again) { setAmount(""); setDesc(""); } else onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { submitLock.release(); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Lançar custo</DialogTitle>
          <DialogDescription>Escolha o lote, ou "Geral da fazenda" para custos de cerca, trator, roçada e outros que servem a todos.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Lote</Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="geral">Geral da fazenda</SelectItem>
                {lots.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {target === "geral" && farms.length >= 2 && (
            <div>
              <Label>De qual fazenda é este custo?</Label>
              <Select value={farmId || "none"} onValueChange={(v) => setFarmId(v === "none" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {farms.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}
                  <SelectItem value="none">Sem fazenda (vale para todas)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="c-amount">Valor (R$)</Label><Input id="c-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ex.: 1.500" /></div>
            <div><Label htmlFor="c-date">Data</Label><Input id="c-date" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div>
            <Label>Categoria</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{CATTLE_COST_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label htmlFor="c-desc">O que foi (opcional)</Label><Input id="c-desc" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: sal mineral, 20 sacos" autoComplete="off" /></div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={!valid || busy} onClick={() => submit(true)}>Salvar e lançar outro</Button>
          <Button className="font-semibold" disabled={!valid || busy} onClick={() => submit(false)}>{busy ? "Salvando…" : "Salvar custo"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- venda
function SaleDialog({ open, onOpenChange, lots, costs, sales, losses, initialLot, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; lots: Lot[]; costs: CattleCost[]; sales: CattleSale[]; losses: CattleLoss[]; initialLot: string; onSaved: () => Promise<void>;
}) {
  const add = useServerFn(addCattleSale);
  const [lotId, setLotId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [heads, setHeads] = useState("");
  const [arrobas, setArrobas] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(false);

  const left = (id: string) => { const l = lots.find((x) => x.id === id); return l ? summarizeLot(l, costs, sales, todayIso(), losses).headsLeft : 0; };

  if (open !== seed) {
    setSeed(open);
    if (open) { setLotId(initialLot); setDate(todayIso()); setHeads(String(left(initialLot) || "")); setArrobas(""); setAmount(""); }
  }

  const headsN = Number.parseInt(heads, 10);
  const arrN = arrobas.trim() === "" ? null : parseMoney(arrobas);
  const amountN = parseMoney(amount);
  const valid = lotId !== "" && headsN > 0 && headsN <= left(lotId) && amountN !== null && amountN > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (arrobas.trim() === "" || (arrN !== null && arrN > 0));
  const perArroba = amountN !== null ? pricePerArroba(amountN, arrN) : null;

  async function submit() {
    if (!valid || amountN === null) return;
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      await add({ data: { lot_id: lotId, date, head_count: headsN, arrobas: arrN, amount: amountN } });
      await onSaved();
      toast.success("Venda registrada");
      onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { submitLock.release(); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar venda</DialogTitle>
          <DialogDescription>Pode vender o lote todo ou só parte dele.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Lote</Label>
            <Select value={lotId} onValueChange={(v) => { setLotId(v); setHeads(String(left(v) || "")); }}>
              <SelectTrigger><SelectValue placeholder="Escolha o lote" /></SelectTrigger>
              <SelectContent>{lots.map((l) => <SelectItem key={l.id} value={l.id}>{l.name} ({left(l.id)} cab.)</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="s-heads">Cabeças vendidas</Label><Input id="s-heads" inputMode="numeric" value={heads} onChange={(e) => setHeads(e.target.value.replace(/\D/g, ""))} /></div>
            <div><Label htmlFor="s-date">Data</Label><Input id="s-date" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="s-amount">Valor total (R$)</Label><Input id="s-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ex.: 45.000" /></div>
            <div><Label htmlFor="s-arr">Arrobas (@), se souber</Label><Input id="s-arr" inputMode="decimal" value={arrobas} onChange={(e) => setArrobas(e.target.value)} placeholder="Ex.: 150" /></div>
          </div>
          {perArroba !== null && <p className="text-sm text-muted-foreground">Preço por arroba: <b>{BRL.format(perArroba)}</b></p>}
          {headsN > left(lotId) && lotId !== "" && <p className="text-sm font-medium text-amber-700">Este lote só tem {left(lotId)} cabeças na fazenda.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="font-semibold" disabled={!valid || busy} onClick={submit}>{busy ? "Salvando…" : "Registrar venda"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- ponto de equilíbrio
function BreakEven({ summary, defaultArrobas }: { summary: ReturnType<typeof summarizeLot>; defaultArrobas: number | null }) {
  const [txt, setTxt] = useState(defaultArrobas ? String(defaultArrobas).replace(".", ",") : "");
  const per = parseMoney(txt);
  const be = per !== null && per > 0 ? breakEvenPerArroba(summary, per) : null;
  const [priceTxt, setPriceTxt] = useState("");
  const price = parseMoney(priceTxt);
  const sim = per !== null && price !== null ? projectLot(summary, per, price) : null;
  return (
    <div className="rounded-md border border-dashed bg-muted/30 p-3 text-sm">
      <p className="font-medium">Simular a venda (só uma estimativa, não grava nada)</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Label htmlFor={`be-${summary.invested}-${summary.headsLeft}`} className="text-muted-foreground">Arrobas por cabeça na venda</Label>
        <Input id={`be-${summary.invested}-${summary.headsLeft}`} className="h-11 w-28" inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Ex.: 18" />
      </div>
      {be === null ? (
        <p className="mt-2 text-xs text-muted-foreground">Informe as arrobas que espera por cabeça para ver o preço mínimo.</p>
      ) : be === 0 ? (
        <p className="mt-2 font-medium text-primary">O que já foi vendido cobriu todo o custo do lote.</p>
      ) : (
        <p className="mt-2">Para não ter prejuízo, a arroba precisa ser de pelo menos <b>{BRL.format(be)}</b> <span className="text-xs text-muted-foreground">(considera o que já foi vendido e as {summary.headsLeft} cabeças que sobraram)</span></p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Label htmlFor={`sim-${summary.invested}-${summary.headsLeft}`} className="text-muted-foreground">Preço da arroba que espero (R$)</Label>
        <Input id={`sim-${summary.invested}-${summary.headsLeft}`} className="h-11 w-32" inputMode="decimal" value={priceTxt} onChange={(e) => setPriceTxt(e.target.value)} placeholder="Ex.: 310" />
      </div>
      {sim ? (
        <p className={`mt-2 font-medium ${sim.result < 0 ? "text-destructive" : "text-primary"}`}>
          Se vender a {BRL.format(price ?? 0)} por arroba: {sim.result < 0 ? "prejuízo estimado de" : "lucro estimado de"} {BRL.format(Math.abs(sim.result))}
          <span className="font-normal text-muted-foreground"> · {BRL.format(Math.abs(sim.perHead))} por cabeça{sim.returnPct !== null ? ` · ${sim.returnPct >= 0 ? "+" : "−"}${NUM.format(Math.abs(sim.returnPct))}% sobre o investido` : ""} · vendendo as {summary.headsLeft} cabeças que sobraram</span>
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Informe as arrobas por cabeça e o preço da arroba que espera para ver o lucro estimado.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- baixa
function LossDialog({ open, onOpenChange, lots, costs, sales, losses, initialLot, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; lots: Lot[]; costs: CattleCost[]; sales: CattleSale[]; losses: CattleLoss[]; initialLot: string; onSaved: () => Promise<void>;
}) {
  const add = useServerFn(addCattleLoss);
  const [lotId, setLotId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [heads, setHeads] = useState("1");
  const [notes, setNotes] = useState("");
  const [cause, setCause] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(false);

  const left = (id: string) => { const l = lots.find((x) => x.id === id); return l ? summarizeLot(l, costs, sales, todayIso(), losses).headsLeft : 0; };

  if (open !== seed) {
    setSeed(open);
    if (open) { setLotId(initialLot); setDate(todayIso()); setHeads("1"); setNotes(""); setCause(""); }
  }

  const headsN = Number.parseInt(heads, 10);
  const valid = lotId !== "" && headsN > 0 && headsN <= left(lotId) && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= (lots.find((l) => l.id === lotId)?.entry_date ?? "");

  async function submit() {
    if (!valid) return;
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      await add({ data: { lot_id: lotId, date, head_count: headsN, notes: notes.trim() || null, ...(cause ? { cause: cause as (typeof LOSS_CAUSES)[number] } : {}) } });
      await onSaved();
      toast.success("Baixa registrada");
      onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { submitLock.release(); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar baixa</DialogTitle>
          <DialogDescription>Animal que morreu, foi roubado ou sumiu. O custo do lote continua e passa a ser dividido entre os que sobraram.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Lote</Label>
            <Select value={lotId} onValueChange={setLotId}>
              <SelectTrigger><SelectValue placeholder="Escolha o lote" /></SelectTrigger>
              <SelectContent>{lots.map((l) => <SelectItem key={l.id} value={l.id}>{l.name} ({left(l.id)} cab.)</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="l-heads">Quantas cabeças</Label><Input id="l-heads" inputMode="numeric" value={heads} onChange={(e) => setHeads(e.target.value.replace(/\D/g, ""))} /></div>
            <div><Label htmlFor="l-date">Data</Label><Input id="l-date" type="date" value={date} min={lots.find((l) => l.id === lotId)?.entry_date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
              {lotId !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < (lots.find((l) => l.id === lotId)?.entry_date ?? "") && (
                <p role="alert" className="mt-1 text-sm font-medium text-amber-700">A data não pode ser antes da entrada do lote ({(lots.find((l) => l.id === lotId)?.entry_date ?? "").split("-").reverse().join("/")}).</p>
              )}</div>
          </div>
          <div>
            <Label>O que foi? (opcional)</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {LOSS_CAUSES.map((c) => (
                <Button key={c} type="button" size="sm" variant={cause === c ? "default" : "outline"} onClick={() => setCause(cause === c ? "" : c)}>{CAUSE_LABEL[c]}</Button>
              ))}
            </div>
          </div>
          <div><Label htmlFor="l-notes">O que aconteceu (opcional)</Label><Input id="l-notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: picada de cobra, doença" /></div>
          {headsN > left(lotId) && lotId !== "" && <p className="text-sm font-medium text-amber-700">Este lote só tem {left(lotId)} cabeças na fazenda.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="font-semibold" disabled={!valid || busy} onClick={submit}>{busy ? "Salvando…" : "Registrar baixa"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WeighDialog({ open, onOpenChange, lots, initialLot, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; lots: Lot[]; initialLot: string; onSaved: () => Promise<void>;
}) {
  const add = useServerFn(addCattleWeighing);
  const [lotId, setLotId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [kg, setKg] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(false);
  if (open !== seed) {
    setSeed(open);
    if (open) { setLotId(initialLot); setDate(todayIso()); setKg(""); setNotes(""); }
  }
  const kgN = parseMoney(kg);
  const entry = lots.find((l) => l.id === lotId)?.entry_date ?? "";
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= entry && date <= todayIso();
  const valid = lotId !== "" && kgN !== null && kgN > 0 && kgN <= 2000 && dateOk;

  async function submit() {
    if (!valid || kgN === null) return;
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      await add({ data: { lot_id: lotId, date, avg_weight_kg: kgN, notes: notes.trim() || null } });
      await onSaved();
      toast.success("Pesagem registrada");
      onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { submitLock.release(); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar pesagem</DialogTitle>
          <DialogDescription>Peso médio por cabeça do lote (pesou uma amostra ou o lote todo e dividiu). Com duas pesagens o app calcula o ganho de peso por dia.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Lote</Label>
            <Select value={lotId} onValueChange={setLotId}>
              <SelectTrigger><SelectValue placeholder="Escolha o lote" /></SelectTrigger>
              <SelectContent>{lots.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="w-kg">Peso médio (kg)</Label><Input id="w-kg" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="Ex.: 345" /></div>
            <div><Label htmlFor="w-date">Data</Label><Input id="w-date" type="date" value={date} min={entry || undefined} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
              {lotId !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < entry && <p role="alert" className="mt-1 text-sm font-medium text-amber-700">A data não pode ser antes da entrada do lote ({fmtDate(entry)}).</p>}</div>
          </div>
          {lotId !== "" && kg.trim() !== "" && (kgN === null || kgN <= 0 || kgN > 2000) && <p role="alert" className="text-sm font-medium text-amber-700">Peso inválido: use um número entre 1 e 2.000 kg.</p>}
          {/^\d{4}-\d{2}-\d{2}$/.test(date) && date > todayIso() && <p role="alert" className="text-sm font-medium text-amber-700">A data da pesagem não pode ser no futuro.</p>}
          {lotId === "" && <p className="text-xs text-muted-foreground">Escolha o lote para registrar.</p>}
          <div><Label htmlFor="w-notes">Observação (opcional)</Label><Input id="w-notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: pesou 10 animais" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="font-semibold" disabled={!valid || busy} onClick={submit}>{busy ? "Salvando…" : "Registrar pesagem"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- nascimento
function BirthDialog({ open, onOpenChange, dams, sires, initialLot, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; dams: Lot[]; sires: string[]; initialLot: string; onSaved: () => Promise<void>;
}) {
  const add = useServerFn(addCattleBirth);
  const [damId, setDamId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [sex, setSex] = useState<"macho" | "femea">("femea");
  const [heads, setHeads] = useState("1");
  const [sire, setSire] = useState("");
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(false);

  if (open !== seed) {
    setSeed(open);
    if (open) { setDamId(initialLot); setDate(todayIso()); setSex("femea"); setHeads("1"); setSire(""); }
  }

  const headsN = Number.parseInt(heads, 10);
  const valid = damId !== "" && headsN > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  async function submit() {
    if (!valid) return;
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      await add({ data: { dam_lot_id: damId, date, sex, head_count: headsN, sire_name: sire.trim() || null } });
      await onSaved();
      toast.success(headsN > 1 ? (sex === "femea" ? `${headsN} bezerras registradas` : `${headsN} bezerros registrados`) : sex === "femea" ? "Bezerra registrada" : "Bezerro registrado");
      onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { submitLock.release(); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar nascimento</DialogTitle>
          <DialogDescription>O bezerro entra no estoque com a data de nascimento e o touro pai.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Matrizes (mãe)</Label>
            <Select value={damId} onValueChange={setDamId}>
              <SelectTrigger><SelectValue placeholder="Escolha o lote de matrizes" /></SelectTrigger>
              <SelectContent>{dams.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Sexo</Label>
            <div className="mt-1 flex gap-2">
              <Button type="button" variant={sex === "femea" ? "default" : "outline"} onClick={() => setSex("femea")}>Fêmea</Button>
              <Button type="button" variant={sex === "macho" ? "default" : "outline"} onClick={() => setSex("macho")}>Macho</Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="b-heads">Quantos nasceram</Label><Input id="b-heads" inputMode="numeric" value={heads} onChange={(e) => setHeads(e.target.value.replace(/\D/g, ""))} /></div>
            <div><Label htmlFor="b-date">Data de nascimento</Label><Input id="b-date" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div>
            <Label htmlFor="b-sire">Touro pai (opcional)</Label>
            <Input id="b-sire" list="b-sires" maxLength={80} value={sire} onChange={(e) => setSire(e.target.value)} placeholder="Nome ou brinco do touro" autoComplete="off" />
            <datalist id="b-sires">{sires.map((n) => <option key={n} value={n} />)}</datalist>
            <p className="mt-1 text-xs text-muted-foreground">Para fêmeas, o app mostra as filhas de cada touro e ajuda a evitar cobertura com o pai.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="font-semibold" disabled={!valid || busy} onClick={submit}>{busy ? "Salvando…" : "Registrar nascimento"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
