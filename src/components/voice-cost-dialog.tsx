import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createCostSplit, upsertCost } from "@/lib/data.functions";
import { addCattleCost } from "@/lib/cattle.functions";
import { COST_CATEGORY_NAMES } from "@/lib/cost-import";
import { cleanDescription, parseSpokenCost } from "@/lib/voice-parse";
import { lastTarget, rememberLast } from "@/lib/last-used";
import { useFarm } from "@/lib/farm-selection";
import { BRL } from "@/lib/calc";
import { createSubmitLock } from "@/lib/submit-lock";

const submitLock = createSubmitLock();

type FieldLite = { id: string; name: string; property_id?: string | null };

// Reconhecimento de voz do próprio navegador (Chrome/Edge/Safari). O áudio é tratado pelo navegador; o app só recebe o texto.
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
function getRecognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function VoiceCostDialog({
  open,
  onOpenChange,
  fields,
  cattle = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Talhões (lavoura) ou lotes (pecuária). */
  fields: FieldLite[];
  /** Pecuária: "fields" são lotes e "todos/geral" vira custo geral da fazenda. */
  cattle?: boolean;
}) {
  const noun = cattle ? "lote" : "talhão";
  const farmCtx = useFarm();
  // Com "Todas as fazendas" e 2+ fazendas, dividir só entre os talhões de UMA fazenda (nunca misturando).
  const farmIds = [...new Set(fields.map((f) => f.property_id).filter(Boolean))] as string[];
  const multiFarm = !cattle && !farmCtx.selected && farmIds.length > 1;
  const farmOptions = multiFarm ? farmIds.map((id) => ({ id, name: farmCtx.farms.find((x) => x.id === id)?.name ?? "Fazenda" })) : [];
  const splitTargets = multiFarm ? farmOptions.map((o) => `farm:${o.id}`) : ["all"];
  const addCattle = useServerFn(addCattleCost);
  const qc = useQueryClient();
  const save = useServerFn(upsertCost);
  const saveSplit = useServerFn(createCostSplit);
  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false); // o usuário ainda quer ouvir (só para quando ele tocar em parar)
  const textRef = useRef("");
  const restartsRef = useRef(0);
  // Só decide no navegador (depois da hidratação), para o servidor e o cliente renderizarem o mesmo na primeira vez.
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(getRecognition() !== null); }, []);

  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [category, setCategory] = useState<string>("Outros");
  const [target, setTarget] = useState<string>("");
  const [issues, setIssues] = useState<string[]>([]);
  const [fromMemory, setFromMemory] = useState(false); // talhão veio do último usado, não da fala
  const [busy, setBusy] = useState(false);

  function apply(spoken: string) {
    textRef.current = spoken;
    setText(spoken);
    if (spoken.trim() === "") { setAmount(""); setIssues([]); return; }
    const p = parseSpokenCost(spoken, fields);
    setAmount(p.amount !== null ? String(p.amount) : "");
    setDate(p.date);
    setCategory(p.category);
    const remembered = !cattle && p.target === null && !p.issues.some((i) => i.startsWith("Não achei o talhão")) ? lastTarget(fields.map((f) => f.id), splitTargets) : null;
    const spokenAll = multiFarm && p.target === "all";
    setTarget(spokenAll ? "" : p.target ?? remembered ?? "");
    setFromMemory(p.target === null && remembered !== null);
    setIssues(p.issues);
  }

  function reset() {
    wantRef.current = false;
    textRef.current = "";
    try { recRef.current?.stop(); } catch { /* já parado */ }
    setListening(false); setText(""); setAmount(""); setDate(todayIso()); setCategory("Outros"); setTarget(""); setIssues([]); setFromMemory(false);
  }

  useEffect(() => () => { wantRef.current = false; try { recRef.current?.stop(); } catch { /* sem efeito */ } }, []);

  // O navegador encerra a escuta em qualquer pausa. Para você poder pensar entre uma frase e outra,
  // reiniciamos a escuta sozinhos (até um limite) e juntamos o que foi dito. Só para quando você tocar em parar.
  function startSession() {
    const SR = getRecognition();
    if (!SR) return;
    const base = textRef.current;
    const rec = new SR();
    rec.lang = "pt-BR";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      let out = "";
      for (let i = 0; i < e.results.length; i++) out += e.results[i][0].transcript + " ";
      apply(`${base} ${out}`.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantRef.current = false;
        toast.error("Permita o uso do microfone no navegador para falar o custo.");
      } else if (e.error === "audio-capture") {
        wantRef.current = false;
        toast.error("Não encontrei o microfone.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        wantRef.current = false;
        toast.error("Não consegui ouvir. Você pode digitar a frase.");
      }
    };
    rec.onend = () => {
      if (wantRef.current && restartsRef.current < 8) {
        restartsRef.current += 1;
        try { startSession(); return; } catch { /* cai para parar */ }
      }
      wantRef.current = false;
      setListening(false);
    };
    recRef.current = rec;
    try { rec.start(); } catch { wantRef.current = false; setListening(false); }
  }

  function toggleListen() {
    if (listening) {
      wantRef.current = false;
      try { recRef.current?.stop(); } catch { /* sem efeito */ }
      return;
    }
    if (!getRecognition()) return;
    wantRef.current = true;
    restartsRef.current = 0;
    setListening(true);
    startSession();
  }

  const n = Number(amount.replace(",", "."));
  const valid = n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && target !== "";
  const unknownIssues = issues.filter((i) => i !== "Categoria não reconhecida");

  async function confirm(again: boolean) {
    if (!valid) return;
    if (!submitLock.take()) return;
    setBusy(true);
    try {
      const common = { category, description: cleanDescription(text).slice(0, 300) || null, amount: n, date, notes: "Lançado por voz." };
      if (cattle) {
        await addCattle({ data: { lot_id: target === "all" ? null : target, property_id: target === "all" ? farmCtx.selected?.id ?? null : null, category, description: common.description, amount: n, date } });
        toast.success("Custo lançado");
        await qc.invalidateQueries();
        if (again) reset(); else { reset(); onOpenChange(false); }
        return;
      }
      if (target === "all" || target.startsWith("farm:")) {
        const ids = target === "all" ? fields.map((f) => f.id) : fields.filter((f) => f.property_id === target.slice(5)).map((f) => f.id);
        const r = await saveSplit({ data: { ...common, field_ids: ids } });
        toast.success(`Custo dividido entre ${r.count} talhões`);
      } else {
        await save({ data: { ...common, field_id: target } });
        toast.success("Custo lançado");
      }
      if (!cattle) rememberLast(target, category);
      await qc.invalidateQueries();
      if (again) reset(); else { reset(); onOpenChange(false); }
    } catch (e) {
      toast.error("Erro", { description: (e as Error).message });
    } finally {
      submitLock.release(); setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cattle ? "Lançar custo da pecuária falando" : "Lançar custo falando"}</DialogTitle>
          <DialogDescription>
            {cattle
              ? "Fale o valor, o que foi e o lote. Ex.: “sal mineral 800 reais lote março ontem”, ou diga “geral” para custo da fazenda toda. Pode fazer pausas: ele continua ouvindo até você tocar em parar. Você confere antes de salvar."
              : "Fale o valor, o que foi e o talhão. Ex.: “diesel 450 reais talhão 1 ontem”. Pode fazer pausas: ele continua ouvindo até você tocar em parar. Você confere antes de salvar."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {supported ? (
            <Button
              type="button"
              size="lg"
              variant={listening ? "destructive" : "default"}
              className="h-16 w-full text-lg font-semibold"
              onClick={toggleListen}
            >
              {listening ? <><Square className="mr-2 h-6 w-6" />Ouvindo... toque para parar</> : <><Mic className="mr-2 h-6 w-6" />Toque e fale o custo</>}
            </Button>
          ) : (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              Este navegador não tem reconhecimento de voz. Use o Chrome, Edge ou Safari, ou digite a frase abaixo.
            </p>
          )}

          <div>
            <Label htmlFor="voice-text">O que entendi (pode corrigir ou digitar)</Label>
            <Textarea id="voice-text" rows={2} value={text} onChange={(e) => apply(e.target.value)} placeholder="Ex.: adubo 1.500 reais todos os talhões dia 5" />
          </div>

          {text.trim() !== "" && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Valor (R$)</Label>
                  <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
                <div>
                  <Label>Data</Label>
                  <Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
                </div>
              </div>
              <div className="grid gap-3">
                <div>
                  <Label>Categoria</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{COST_CATEGORY_NAMES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label>{cattle ? "Lote" : "Talhão"}</Label>
                <div className="mt-1 flex flex-wrap gap-2">
                  {fields.map((f) => (
                    <Button key={f.id} type="button" size="sm" variant={target === f.id ? "default" : "outline"} onClick={() => { setTarget(f.id); setFromMemory(false); }}>
                      {f.name}
                    </Button>
                  ))}
                  {multiFarm ? farmOptions.map((o) => (
                    <Button key={o.id} type="button" size="sm" variant={target === `farm:${o.id}` ? "default" : "outline"} onClick={() => { setTarget(`farm:${o.id}`); setFromMemory(false); }}>
                      Todos os talhões de {o.name}
                    </Button>
                  )) : (
                    <Button type="button" size="sm" variant={target === "all" ? "default" : "outline"} onClick={() => { setTarget("all"); setFromMemory(false); }}>
                      {cattle ? "Geral da fazenda" : "Todos (pela área)"}
                    </Button>
                  )}
                </div>
              </div>
              {fromMemory && target !== "" && (
                <p className="text-sm text-muted-foreground">{cattle ? "Lote" : "Talhão"}: o mesmo do último lançamento. Toque em outro para trocar.</p>
              )}
              {(unknownIssues.length > 0 || target === "") && (
                <p className="text-sm font-medium text-amber-700">
                  {[...unknownIssues, ...(target === "" && !unknownIssues.some((i) => i.startsWith("Não achei o talhão")) ? [multiFarm ? "Escolha de qual fazenda: Todos os talhões de …" : `Escolha o ${noun}`] : [])].join(" · ")}
                </p>
              )}
              {issues.includes("Categoria não reconhecida") && category === "Outros" && (
                <p className="text-sm text-muted-foreground">Não entendi a categoria. Se precisar, escolha acima antes de salvar.</p>
              )}
              {valid && <p className="text-sm text-muted-foreground">Vai lançar <b>{BRL.format(n)}</b> em <b>{category}</b>.</p>}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" disabled={!valid || busy} onClick={() => confirm(true)}>Salvar e falar outro</Button>
            <Button size="lg" className="font-semibold" disabled={!valid || busy} onClick={() => confirm(false)}>
              {busy ? "Salvando..." : "Salvar custo"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
