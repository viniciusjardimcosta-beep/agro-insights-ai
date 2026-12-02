import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Camera, FileSpreadsheet, Loader2, LogOut, Mic, Sprout, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { clearMonitoringUser } from "@/lib/monitoring";
import { toUserMessage } from "@/lib/errors";
import { BRL } from "@/lib/calc";
import { COST_CATEGORY_NAMES } from "@/lib/cost-import";
import { CATTLE_COST_CATEGORIES } from "@/lib/cattle";
import { CostImportDialog } from "@/components/cost-import-dialog";
import { TeamResults } from "@/components/team-results";
import { cleanDescription, parseSpokenCost } from "@/lib/voice-parse";
import { createSubmitLock } from "@/lib/submit-lock";
import { can, PROFILE_INFO, type TeamProfile } from "@/lib/team";
import { getTeamOptions, type MyTeam } from "@/lib/team.functions";
import {
  memberAddCattleLoss, memberAddCattleSale, memberAddCost, memberAddCosts, memberAddCropSale, memberDeleteEntry, memberImportCosts,
  memberListEntries, type MemberEntry,
} from "@/lib/team-entry.functions";
import { readNotebookPhotoAsMember } from "@/lib/photo.functions";
import type { NotebookItem } from "@/lib/notebook-photo";

type Member = Extract<MyTeam, { is_member: true }>;
const lock = createSubmitLock();

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const dateBR = (iso: string) => iso.split("-").reverse().join("/");

/** App enxuto do funcionário: só o que a permissão dele deixa fazer. Sem assinatura, trial nem menus do dono. */
export function TeamShell({ me }: { me: Member }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const options = useQuery({ queryKey: ["team-options"], queryFn: () => getTeamOptions(), retry: false });
  const canCost = can(me.permissions, "lancar_custos");
  const canSale = can(me.permissions, "lancar_vendas") && (options.data?.fields.length ?? 0) > 0;
  const canCattle = can(me.permissions, "lancar_vendas") && (options.data?.lots.some((l) => (l.remaining ?? 1) > 0) ?? false);
  const canImport = can(me.permissions, "importar_planilha");
  const canResults = can(me.permissions, "ver_resultados");
  const first = canCost ? "custo" : canSale ? "venda" : canCattle ? "gado" : "lista";
  const seesAll = can(me.permissions, "ver_lancamentos");

  async function logout() {
    clearMonitoringUser();
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    toast.success("Você saiu da conta.");
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background px-4">
        <div className="flex min-w-0 items-center gap-2 font-bold">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground"><Sprout className="h-4 w-4" /></span>
          <span className="truncate">AgroIntel AI</span>
        </div>
        <Button variant="ghost" size="sm" onClick={logout}><LogOut className="mr-1 h-4 w-4" /> Sair</Button>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-5 pb-16">
        <div>
          <h1 className="text-xl font-bold">Olá, {me.name.split(" ")[0]}!</h1>
          <p className="text-sm text-muted-foreground">
            Você está na equipe como <Badge variant="secondary">{PROFILE_INFO[me.profile as TeamProfile]?.label ?? me.profile}</Badge>.
            {canCost || can(me.permissions, "lancar_vendas")
              ? " Seus lançamentos entram direto na conta da fazenda, com o seu nome."
              : " Você acompanha os lançamentos da fazenda."}
          </p>
        </div>

        {options.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {options.isError && <p className="text-sm text-destructive">{toUserMessage(options.error)}</p>}

        {options.data && (
          <Tabs defaultValue={first}>
            <TabsList className="w-full flex-wrap h-auto">
              {canCost && <TabsTrigger value="custo" className="flex-1">Lançar custo</TabsTrigger>}
              {canSale && <TabsTrigger value="venda" className="flex-1">Venda de safra</TabsTrigger>}
              {canCattle && <TabsTrigger value="gado" className="flex-1">Venda de gado</TabsTrigger>}
              {canImport && <TabsTrigger value="planilha" className="flex-1">Planilha</TabsTrigger>}
              {canResults && <TabsTrigger value="resultados" className="flex-1">Resultados</TabsTrigger>}
              <TabsTrigger value="lista" className="flex-1">{seesAll || !(canCost || canSale) ? "Lançamentos" : "Meus lançamentos"}</TabsTrigger>
            </TabsList>
            {canCost && (
              <TabsContent value="custo"><CostForm options={options.data} cattle={(me.activities ?? []).includes("pecuaria")} /></TabsContent>
            )}
            {canImport && <TabsContent value="planilha"><ImportCard options={options.data} cattle={(me.activities ?? []).includes("pecuaria")} /></TabsContent>}
            {canResults && <TabsContent value="resultados"><TeamResults /></TabsContent>}
            {canSale && <TabsContent value="venda"><SaleForm options={options.data} /></TabsContent>}
            {canCattle && <TabsContent value="gado"><CattleForm options={options.data} /></TabsContent>}
            <TabsContent value="lista"><EntryList options={options.data} seesAll={seesAll} canEditOthers={can(me.permissions, "editar_alheios")} canCost={canCost} canSale={can(me.permissions, "lancar_vendas")} /></TabsContent>
          </Tabs>
        )}

        {!canCost && !can(me.permissions, "lancar_vendas") && !canResults && (
          <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
            Seu perfil é de consulta. Se precisar lançar ou ver resultados, peça ao dono da conta.
          </p>
        )}
      </main>
    </div>
  );
}

type Options = Awaited<ReturnType<typeof getTeamOptions>>;

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
function getRecognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function ImportCard({ options, cattle }: { options: Options; cattle: boolean }) {
  const [open, setOpen] = useState(false);
  const targets = useMemo(() => {
    const t: { id: string; name: string }[] = options.fields.map((f) => ({ id: `field:${f.id}`, name: f.name }));
    if (cattle) {
      for (const l of options.lots) t.push({ id: `lot:${l.id}`, name: lotLabel(l.name) });
      for (const p of options.farms.filter((x) => x.activity === "pecuaria" || x.activity === "ilp")) t.push({ id: `farm:${p.id}`, name: `Geral — ${p.name}` });
    }
    return t;
  }, [options, cattle]);
  const categories = useMemo(() => [...new Set([...COST_CATEGORY_NAMES, ...(cattle ? CATTLE_COST_CATEGORIES : [])])], [cattle]);
  async function save(rows: Parameters<typeof memberImportCosts>[0]["data"]["rows"]) {
    // Cada destino aceita só as categorias dele; o que não se encaixa vai como "Outros".
    const fix = (r: (typeof rows)[number]) => {
      const list: readonly string[] = r.target.kind === "field" ? COST_CATEGORY_NAMES : CATTLE_COST_CATEGORIES;
      return list.includes(r.category) ? r : { ...r, category: "Outros" };
    };
    await memberImportCosts({ data: { rows: rows.map(fix) } });
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Importar planilha</CardTitle>
        <CardDescription>Excel (.xlsx) ou CSV. Você confere as linhas antes de lançar; nada entra sem a sua confirmação.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {targets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há talhão ou lote liberado para você lançar.</p>
        ) : (
          <Button className="w-full" onClick={() => setOpen(true)}><FileSpreadsheet className="mr-2 h-4 w-4" /> Escolher planilha</Button>
        )}
        <p className="text-xs text-muted-foreground">Uma linha por custo, com data e valor. Coloque o nome do talhão{cattle ? " ou do lote" : ""} em uma coluna, ou escolha o destino na tela seguinte.</p>
        <CostImportDialog open={open} onOpenChange={setOpen} fields={targets} costs={[]} member={{ save, categories }} />
      </CardContent>
    </Card>
  );
}

function lotLabel(name: string) {
  return /^lote\b/i.test(name.trim()) ? name.trim() : `Lote ${name}`;
}

function CostForm({ options, cattle }: { options: Options; cattle: boolean }) {
  const qc = useQueryClient();
  const targets = useMemo(() => {
    const t: { value: string; label: string }[] = options.fields.map((f) => ({ value: `field:${f.id}`, label: `${f.name} (${f.crop})` }));
    if (cattle) {
      for (const l of options.lots) t.push({ value: `lot:${l.id}`, label: lotLabel(l.name) });
      for (const p of options.farms.filter((x) => x.activity === "pecuaria" || x.activity === "ilp")) t.push({ value: `farm:${p.id}`, label: `Geral — ${p.name}` });
    }
    return t;
  }, [options, cattle]);

  const [target, setTarget] = useState("");
  const [category, setCategory] = useState("Outros");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [description, setDescription] = useState("");
  const [heard, setHeard] = useState("");
  const [photoOpen, setPhotoOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  useEffect(() => { setSupported(getRecognition() !== null); }, []);
  useEffect(() => () => { try { recRef.current?.stop(); } catch { /* sem efeito */ } }, []);

  function apply(spoken: string) {
    setHeard(spoken);
    const p = parseSpokenCost(spoken, [...options.fields, ...options.lots].map((x) => ({ id: x.id, name: x.name })));
    if (p.amount !== null) setAmount(String(p.amount).replace(".", ","));
    setDate(p.date);
    setCategory(p.category);
    setDescription(cleanDescription(spoken).slice(0, 300));
    if (p.target && p.target !== "all") {
      const hit = targets.find((t) => t.value.endsWith(`:${p.target}`));
      if (hit) setTarget(hit.value);
    }
  }
  function toggleListen() {
    if (listening) { try { recRef.current?.stop(); } catch { /* sem efeito */ } return; }
    const SR = getRecognition();
    if (!SR) return;
    const rec = new SR();
    rec.lang = "pt-BR"; rec.interimResults = true; rec.continuous = false;
    rec.onresult = (e) => {
      let out = "";
      for (let i = 0; i < e.results.length; i++) out += e.results[i][0].transcript + " ";
      apply(out.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast.error("Permita o uso do microfone no navegador.");
      else if (e.error !== "no-speech" && e.error !== "aborted") toast.error("Não consegui ouvir. Você pode digitar.");
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  }

  const n = num(amount);
  const valid = n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && target !== "";
  const save = useMutation({
    mutationFn: () => {
      const [kind, id] = target.split(":") as ["field" | "lot" | "farm", string];
      return memberAddCost({ data: { target: { kind, id }, category, description: description || null, amount: n, date } });
    },
    onSuccess: () => {
      toast.success("Custo lançado");
      setAmount(""); setDescription(""); setHeard("");
      qc.invalidateQueries({ queryKey: ["member-entries"] }); qc.invalidateQueries({ queryKey: ["team-results"] });
    },
    onError: (e) => toast.error("Não foi possível lançar", { description: toUserMessage(e) }),
    onSettled: () => lock.release(),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Lançar custo</CardTitle>
        <CardDescription>Fale, digite ou use os campos. O custo entra na hora na conta da fazenda.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {supported && (
          <Button type="button" variant={listening ? "destructive" : "outline"} className="w-full" onClick={toggleListen}>
            {listening ? <><Square className="mr-2 h-4 w-4" /> Parar</> : <><Mic className="mr-2 h-4 w-4" /> Falar o custo</>}
          </Button>
        )}
        <Button type="button" variant="outline" className="w-full" onClick={() => setPhotoOpen(true)} disabled={targets.length === 0}>
          <Camera className="mr-2 h-4 w-4" /> Foto do caderno
        </Button>
        <PhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} targets={targets} defaultTarget={target} />
        {heard && <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">Entendi: “{heard}”. Confira abaixo.</p>}
        <div className="space-y-1">
          <Label>Onde</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger><SelectValue placeholder="Escolha o talhão ou lote" /></SelectTrigger>
            <SelectContent>{targets.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
          </Select>
          {targets.length === 0 && <p className="text-xs text-muted-foreground">O dono ainda não cadastrou talhões ou lotes.</p>}
        </div>
        <div className="space-y-1">
          <Label>Categoria</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{COST_CATEGORY_NAMES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="m-amount">Valor (R$)</Label>
            <Input id="m-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="m-date">Data</Label>
            <Input id="m-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="m-desc">Descrição (opcional)</Label>
          <Input id="m-desc" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <Button className="w-full" disabled={!valid || save.isPending} onClick={() => { if (lock.take()) save.mutate(); }}>
          {save.isPending ? "Lançando…" : "Lançar custo"}
        </Button>
      </CardContent>
    </Card>
  );
}

function SaleForm({ options }: { options: Options }) {
  const qc = useQueryClient();
  const [fieldId, setFieldId] = useState("");
  const [bags, setBags] = useState("");
  const [price, setPrice] = useState("");
  const [buyer, setBuyer] = useState("");
  const [date, setDate] = useState(todayIso());
  const b = num(bags), p = num(price);
  const total = b > 0 && p >= 0 ? Math.round(b * p * 100) / 100 : 0;
  const valid = fieldId !== "" && b > 0 && p > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const save = useMutation({
    mutationFn: () => memberAddCropSale({ data: { field_id: fieldId, date, bags: b, price_per_bag: p, buyer: buyer || null } }),
    onSuccess: () => {
      toast.success("Venda lançada");
      setBags(""); setPrice(""); setBuyer("");
      qc.invalidateQueries({ queryKey: ["member-entries"] }); qc.invalidateQueries({ queryKey: ["team-results"] });
    },
    onError: (e) => toast.error("Não foi possível lançar", { description: toUserMessage(e) }),
    onSettled: () => lock.release(),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Venda de safra</CardTitle>
        <CardDescription>Registre a saca vendida. O total é calculado sozinho.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <Label>Talhão</Label>
          <Select value={fieldId} onValueChange={setFieldId}>
            <SelectTrigger><SelectValue placeholder="Escolha o talhão" /></SelectTrigger>
            <SelectContent>{options.fields.map((f) => <SelectItem key={f.id} value={f.id}>{f.name} ({f.crop})</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="s-bags">Sacas</Label><Input id="s-bags" inputMode="decimal" value={bags} onChange={(e) => setBags(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="s-price">Preço por saca (R$)</Label><Input id="s-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="s-buyer">Comprador (opcional)</Label><Input id="s-buyer" value={buyer} maxLength={120} onChange={(e) => setBuyer(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="s-date">Data</Label><Input id="s-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        {total > 0 && <p className="text-sm">Total: <strong>{BRL.format(total)}</strong></p>}
        <Button className="w-full" disabled={!valid || save.isPending} onClick={() => { if (lock.take()) save.mutate(); }}>
          {save.isPending ? "Lançando…" : "Lançar venda"}
        </Button>
      </CardContent>
    </Card>
  );
}

function EntryList({ options, seesAll, canEditOthers, canCost, canSale }: { options: Options; seesAll: boolean; canEditOthers: boolean; canCost: boolean; canSale: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["member-entries"], queryFn: () => memberListEntries(), retry: false });
  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of options.fields) m.set(f.id, f.name);
    for (const l of options.lots) m.set(l.id, lotLabel(l.name));
    for (const p of options.farms) m.set(p.id, p.name);
    return m;
  }, [options]);
  const del = useMutation({
    mutationFn: (e: MemberEntry) => memberDeleteEntry({ data: { kind: e.kind, id: e.id } }),
    onSuccess: () => {
      toast.success("Lançamento apagado");
      qc.invalidateQueries({ queryKey: ["member-entries"] }); qc.invalidateQueries({ queryKey: ["team-results"] });
      qc.invalidateQueries({ queryKey: ["team-options"] }); // o saldo do lote volta e a aba "Venda de gado" reaparece
    },
    onError: (e) => toast.error("Não foi possível apagar", { description: toUserMessage(e) }),
  });
  if (q.isLoading) return <p className="py-4 text-sm text-muted-foreground">Carregando…</p>;
  if (q.isError) return <p className="py-4 text-sm text-destructive">{toUserMessage(q.error)}</p>;
  const { entries, userId } = q.data!;
  if (entries.length === 0) return <p className="py-4 text-sm text-muted-foreground">Nenhum lançamento ainda.</p>;
  const sevenDays = Date.now() - 7 * 86_400_000;
  return (
    <div className="space-y-2">
      {entries.map((e) => {
        const mine = e.created_by === userId;
        // Espelha a regra do banco: apagar o próprio (até 7 dias) exige a permissão de lançar aquele tipo.
        const mayLaunch = e.kind === "crop_sale" || e.kind === "cattle_sale" || e.kind === "cattle_loss" ? canSale : canCost;
        const deletable = (mine && mayLaunch && new Date(e.created_at).getTime() > sevenDays) || canEditOthers;
        return (
          <div key={`${e.kind}-${e.id}`} className="flex items-center justify-between gap-2 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{e.title}</p>
              <p className="truncate text-xs text-muted-foreground">
                {dateBR(e.date)} · {names.get(e.target_id ?? "") ?? "—"}{seesAll && <> · {mine ? "você" : "outra pessoa"}</>}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {e.amount > 0 && <span className="text-sm font-semibold">{BRL.format(e.amount)}</span>}
              {deletable && (
                <Button size="icon" variant="ghost" aria-label="Apagar lançamento" disabled={del.isPending} onClick={() => del.mutate(e)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {(canEditOthers || (entries.some((e) => e.created_by === userId) && (canCost || canSale))) && (
        <p className="pt-1 text-xs text-muted-foreground">
          {canEditOthers ? "Você pode apagar qualquer lançamento." : "Você pode apagar o que lançou nos últimos 7 dias."}
        </p>
      )}
    </div>
  );
}

const MAX_SIDE = 1600;
/** Reduz a foto no próprio celular (lado maior 1600 px, JPEG) para enviar rápido. Devolve base64 puro. */
async function shrink(file: File): Promise<string> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("Não consegui abrir esse arquivo. Escolha uma foto (JPG ou PNG) ou tire a foto de novo."); }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return url.slice(url.indexOf(",") + 1);
}

type PhotoRow = NotebookItem & { picked: boolean; amountStr: string; target: string };

function PhotoDialog({ open, onOpenChange, targets, defaultTarget }: {
  open: boolean; onOpenChange: (v: boolean) => void; targets: { value: string; label: string }[]; defaultTarget: string;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<PhotoRow[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fallback = defaultTarget || (targets.length === 1 ? targets[0].value : "");

  function close(v: boolean) { if (!v) { setRows(null); setNote(null); } onOpenChange(v); }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true); setNote(null);
    try {
      const image = await shrink(file);
      const r = await readNotebookPhotoAsMember({ data: { image } });
      const items = (r as { items?: NotebookItem[] }).items ?? [];
      if (items.length === 0) { setNote("Não encontrei lançamentos nessa foto. Tente de novo com mais luz e a página inteira."); return; }
      setRows(items.map((it) => ({ ...it, picked: true, amountStr: String(it.amount).replace(".", ","), target: fallback })));
    } catch (e) {
      // Também escrito na própria janela: o aviso flutuante pode ficar escondido atrás dela.
      setNote(toUserMessage(e));
      toast.error("Não foi possível ler a foto", { description: toUserMessage(e) });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const chosen = (rows ?? []).filter((r) => r.picked);
  const missingTarget = chosen.filter((r) => r.target === "").length;
  const missingAmount = chosen.filter((r) => !(num(r.amountStr) > 0)).length;
  const ready = chosen.length > 0 && chosen.every((r) => r.target !== "" && num(r.amountStr) > 0);

  async function confirm() {
    if (!ready || !lock.take()) return;
    setBusy(true);
    try {
      await memberAddCosts({
        data: {
          rows: chosen.map((r) => {
            const [kind, id] = r.target.split(":") as ["field" | "lot" | "farm", string];
            return { target: { kind, id }, category: r.category, description: r.description || null, amount: num(r.amountStr), date: r.date };
          }),
        },
      });
      toast.success(`${chosen.length} ${chosen.length === 1 ? "custo lançado" : "custos lançados"}`);
      qc.invalidateQueries({ queryKey: ["member-entries"] }); qc.invalidateQueries({ queryKey: ["team-results"] });
      close(false);
    } catch (e) {
      toast.error("Não foi possível lançar", { description: toUserMessage(e) });
    } finally {
      lock.release(); setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Foto do caderno</DialogTitle>
          <DialogDescription>Fotografe a página. Você confere cada linha antes de lançar.</DialogDescription>
        </DialogHeader>
        {!rows && (
          <>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Lendo a foto…</> : <><Camera className="mr-2 h-4 w-4" /> Tirar ou escolher foto</>}
            </Button>
            {note && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">{note}</p>}
          </>
        )}
        {rows && (
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="space-y-2 rounded-lg border p-3">
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox className="mt-0.5" checked={r.picked} onCheckedChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, picked: v === true } : x)))} />
                  <span className="font-medium">{r.description || "(sem descrição)"} <span className="font-normal text-muted-foreground">· {dateBR(r.date)}{r.dateFound ? "" : " (hoje)"} · {r.category}</span></span>
                </label>
                {r.picked && (
                  <div className="grid grid-cols-2 gap-2">
                    <Input inputMode="decimal" aria-label="Valor" value={r.amountStr} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amountStr: e.target.value } : x)))} />
                    <Select value={r.target} onValueChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, target: v } : x)))}>
                      <SelectTrigger aria-label="Onde"><SelectValue placeholder="Onde?" /></SelectTrigger>
                      <SelectContent>{targets.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            ))}
            {chosen.length > 0 && !ready && (
              <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                {[missingTarget > 0 ? `Escolha "Onde?" em ${missingTarget} ${missingTarget === 1 ? "item" : "itens"}` : "", missingAmount > 0 ? `Informe o valor em ${missingAmount} ${missingAmount === 1 ? "item" : "itens"}` : ""].filter(Boolean).join(" · ")}. Ou desmarque o que não quer lançar.
              </p>
            )}
            {chosen.length === 0 && <p className="text-sm text-muted-foreground">Marque ao menos um item para lançar.</p>}
            <Button className="w-full" disabled={!ready || busy} onClick={confirm}>{busy ? "Lançando…" : `Lançar ${chosen.length} ${chosen.length === 1 ? "custo" : "custos"}`}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CattleForm({ options }: { options: Options }) {
  const qc = useQueryClient();
  const lots = options.lots.filter((l) => (l.remaining ?? 1) > 0);
  const [mode, setMode] = useState<"venda" | "baixa">("venda");
  const [lotId, setLotId] = useState("");
  const [heads, setHeads] = useState("");
  const [arrobas, setArrobas] = useState("");
  const [amount, setAmount] = useState("");
  const [cause, setCause] = useState("morte");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(todayIso());
  const left = lots.find((l) => l.id === lotId)?.remaining;
  const h = Math.floor(num(heads));
  const okBase = lotId !== "" && h > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (left === undefined || h <= left);
  const valid = mode === "venda" ? okBase && num(amount) > 0 : okBase;
  const save = useMutation({
    mutationFn: () =>
      mode === "venda"
        ? memberAddCattleSale({ data: { lot_id: lotId, date, head_count: h, arrobas: num(arrobas) > 0 ? num(arrobas) : null, amount: num(amount) } })
        : memberAddCattleLoss({ data: { lot_id: lotId, date, head_count: h, cause: cause as "morte", notes: notes || null } }),
    onSuccess: () => {
      toast.success(mode === "venda" ? "Venda lançada" : "Baixa lançada");
      setHeads(""); setArrobas(""); setAmount(""); setNotes("");
      qc.invalidateQueries({ queryKey: ["member-entries"] }); qc.invalidateQueries({ queryKey: ["team-results"] });
      qc.invalidateQueries({ queryKey: ["team-options"] });
    },
    onError: (e) => toast.error("Não foi possível lançar", { description: toUserMessage(e) }),
    onSettled: () => lock.release(),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Venda de gado e baixas</CardTitle>
        <CardDescription>Registre a venda de cabeças ou uma baixa (morte, roubo, sumiço).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={mode === "venda" ? "default" : "outline"} onClick={() => setMode("venda")}>Venda</Button>
          <Button type="button" variant={mode === "baixa" ? "default" : "outline"} onClick={() => setMode("baixa")}>Baixa</Button>
        </div>
        <div className="space-y-1">
          <Label>Lote</Label>
          <Select value={lotId} onValueChange={setLotId}>
            <SelectTrigger><SelectValue placeholder="Escolha o lote" /></SelectTrigger>
            <SelectContent>{lots.map((l) => <SelectItem key={l.id} value={l.id}>{l.name} ({l.remaining ?? "?"} cab.)</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="g-heads">Cabeças</Label>
            <Input id="g-heads" inputMode="numeric" value={heads} onChange={(e) => setHeads(e.target.value)} />
            {left !== undefined && h > left && <p className="text-xs text-destructive">Só restam {left} cabeças.</p>}
          </div>
          <div className="space-y-1"><Label htmlFor="g-date">Data</Label><Input id="g-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        {mode === "venda" ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="g-arr">Arrobas (opcional)</Label><Input id="g-arr" inputMode="decimal" value={arrobas} onChange={(e) => setArrobas(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="g-amt">Valor total (R$)</Label><Input id="g-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <Label>Motivo</Label>
              <Select value={cause} onValueChange={setCause}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="morte">Morte</SelectItem><SelectItem value="roubo">Roubo</SelectItem>
                  <SelectItem value="sumico">Sumiço</SelectItem><SelectItem value="outro">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label htmlFor="g-notes">Observação (opcional)</Label><Input id="g-notes" value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} /></div>
          </>
        )}
        <Button className="w-full" disabled={!valid || save.isPending} onClick={() => { if (lock.take()) save.mutate(); }}>
          {save.isPending ? "Lançando…" : mode === "venda" ? "Lançar venda" : "Lançar baixa"}
        </Button>
      </CardContent>
    </Card>
  );
}
