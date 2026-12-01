import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { LogOut, Mic, Sprout, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { cleanDescription, parseSpokenCost } from "@/lib/voice-parse";
import { createSubmitLock } from "@/lib/submit-lock";
import { can, PROFILE_INFO, type TeamProfile } from "@/lib/team";
import { getTeamOptions, type MyTeam } from "@/lib/team.functions";
import {
  memberAddCost, memberAddCropSale, memberDeleteEntry, memberListEntries, type MemberEntry,
} from "@/lib/team-entry.functions";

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
  const first = canCost ? "custo" : canSale ? "venda" : "lista";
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
            <TabsList className="w-full">
              {canCost && <TabsTrigger value="custo" className="flex-1">Lançar custo</TabsTrigger>}
              {canSale && <TabsTrigger value="venda" className="flex-1">Venda de safra</TabsTrigger>}
              <TabsTrigger value="lista" className="flex-1">{seesAll || !(canCost || canSale) ? "Lançamentos" : "Meus lançamentos"}</TabsTrigger>
            </TabsList>
            {canCost && (
              <TabsContent value="custo"><CostForm options={options.data} cattle={(me.activities ?? []).includes("pecuaria")} /></TabsContent>
            )}
            {canSale && <TabsContent value="venda"><SaleForm options={options.data} /></TabsContent>}
            <TabsContent value="lista"><EntryList options={options.data} seesAll={seesAll} canEditOthers={can(me.permissions, "editar_alheios")} canCost={canCost} canSale={can(me.permissions, "lancar_vendas")} /></TabsContent>
          </Tabs>
        )}

        {!canCost && !can(me.permissions, "lancar_vendas") && (
          <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
            Seu perfil é de consulta. Resultados e relatórios para você chegam nas próximas atualizações.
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

function CostForm({ options, cattle }: { options: Options; cattle: boolean }) {
  const qc = useQueryClient();
  const targets = useMemo(() => {
    const t: { value: string; label: string }[] = options.fields.map((f) => ({ value: `field:${f.id}`, label: `${f.name} (${f.crop})` }));
    if (cattle) {
      for (const l of options.lots) t.push({ value: `lot:${l.id}`, label: `Lote ${l.name}` });
      for (const p of options.farms.filter((x) => x.activity !== "lavoura")) t.push({ value: `farm:${p.id}`, label: `Geral — ${p.name}` });
    }
    return t;
  }, [options, cattle]);

  const [target, setTarget] = useState("");
  const [category, setCategory] = useState("Outros");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [description, setDescription] = useState("");
  const [heard, setHeard] = useState("");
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
      qc.invalidateQueries({ queryKey: ["member-entries"] });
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
      qc.invalidateQueries({ queryKey: ["member-entries"] });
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
    for (const l of options.lots) m.set(l.id, `Lote ${l.name}`);
    for (const p of options.farms) m.set(p.id, p.name);
    return m;
  }, [options]);
  const del = useMutation({
    mutationFn: (e: MemberEntry) => memberDeleteEntry({ data: { kind: e.kind, id: e.id } }),
    onSuccess: () => { toast.success("Lançamento apagado"); qc.invalidateQueries({ queryKey: ["member-entries"] }); },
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
        const mayLaunch = e.kind === "crop_sale" ? canSale : canCost;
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
              <span className="text-sm font-semibold">{BRL.format(e.amount)}</span>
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
