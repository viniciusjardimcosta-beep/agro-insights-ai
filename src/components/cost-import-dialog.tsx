import { useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importCosts } from "@/lib/data.functions";
import { addCattleCosts } from "@/lib/cattle.functions";
import { CATTLE_COST_CATEGORIES } from "@/lib/cattle";
import { BRL } from "@/lib/calc";
import { formatDateBR } from "@/lib/format-pt";
import {
  COST_CATEGORY_NAMES,
  buildDrafts,
  decodeCsvBytes,
  detectRoles,
  hasHeaderRow,
  parseCsv,
  type ColumnRole,
  type Draft,
  type ExistingCost,
} from "@/lib/cost-import";
import { readXlsx } from "@/lib/xlsx-reader";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const ROLE_LABEL: Record<ColumnRole, string> = {
  ignore: "Ignorar",
  date: "Data",
  amount: "Valor (R$)",
  category: "Categoria",
  description: "Descrição",
  field: "Talhão",
};

type FieldLite = { id: string; name: string };
type CostLite = { field_id: string; date: string; category: string; amount: number | string };

export function CostImportDialog({
  open,
  onOpenChange,
  fields,
  costs,
  cattle,
  member,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  fields: FieldLite[];
  costs: CostLite[];
  /** Pecuária: "fields" são lotes e "Geral da fazenda" (id "geral") é o custo sem lote. farmId = fazenda dos custos gerais. */
  cattle?: { farmId: string | null };
  /**
   * Funcionário: "fields" traz os destinos permitidos com id "field:ID", "lot:ID" ou "farm:ID" (já filtrados pela
   * fazenda dele). Não há "Todos" nem "Geral": cada linha precisa de um destino. `save` grava no máximo 100 linhas.
   */
  member?: { save: (rows: { target: { kind: "field" | "lot" | "farm"; id: string }; category: string; description: string | null; amount: number; date: string }[]) => Promise<void>; categories: readonly string[] };
}) {
  const qc = useQueryClient();
  const send = useServerFn(importCosts);
  const sendCattle = useServerFn(addCattleCosts);
  const GENERAL = "geral";
  const noun = member ? "Destino" : cattle ? "Lote" : "Talhão";
  const catNames: readonly string[] = member ? member.categories : cattle ? CATTLE_COST_CATEGORIES : COST_CATEGORY_NAMES;
  const roleLabel = (r: ColumnRole) => (r === "field" ? noun : ROLE_LABEL[r]);
  // Mensagens da lógica de leitura falam em "talhão"; na pecuária é "lote".
  const say = (t: string) => (cattle ? t.replace(/Talhão/g, "Lote") : t);
  // Na pecuária, escrever "geral" ou "fazenda" na coluna do lote vale como custo geral.
  const targets = useMemo(() => (cattle ? [...fields, { id: GENERAL, name: "Geral" }, { id: GENERAL, name: "Geral da fazenda" }, { id: GENERAL, name: "Fazenda" }] : fields), [cattle, fields]);
  const fileRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [roles, setRoles] = useState<ColumnRole[]>([]);
  const [skipFirst, setSkipFirst] = useState(true);
  const [defaultTarget, setDefaultTarget] = useState<string>(member ? "" : cattle ? "geral" : "all");
  const [edits, setEdits] = useState<Record<number, Partial<Draft>>>({});
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const rows = sheets[sheetIdx]?.rows ?? [];

  function reset() {
    setFileName(""); setSheets([]); setSheetIdx(0); setRoles([]); setEdits({}); setPicked({});
    if (fileRef.current) fileRef.current.value = "";
  }

  function loadSheet(data: { name: string; rows: string[][] }[], idx: number) {
    const r = data[idx]?.rows ?? [];
    const header = hasHeaderRow(r);
    setSheetIdx(idx);
    setSkipFirst(header);
    setRoles(detectRoles(header ? (r[0] ?? []) : [], header ? r.slice(1) : r));
    setEdits({}); setPicked({});
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { toast.error("Arquivo grande demais (máximo 5 MB)."); return; }
    try {
      const buf = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      let data: { name: string; rows: string[][] }[];
      if (lower.endsWith(".xlsx")) data = await readXlsx(buf);
      else if (lower.endsWith(".xls")) { toast.error("Arquivo .xls antigo: abra no Excel e salve como .xlsx ou CSV."); return; }
      else data = [{ name: "Planilha", rows: parseCsv(decodeCsvBytes(new Uint8Array(buf))) }];
      data = data.filter((s) => s.rows.some((r) => r.some((c) => c.trim() !== "")));
      if (data.length === 0) { toast.error("Não encontrei dados nesse arquivo."); return; }
      setFileName(file.name);
      setSheets(data);
      loadSheet(data, 0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler o arquivo.");
    }
  }

  const existing: ExistingCost[] = useMemo(
    () => costs.map((c) => ({ field_id: c.field_id, date: c.date, category: c.category, amount: Number(c.amount) })),
    [costs],
  );

  const built = useMemo(
    () => (rows.length === 0 ? null : buildDrafts(rows, { roles, fields: targets, defaultTarget: defaultTarget || null, existing, skipFirst, mapCategory: cattle || member ? (c) => (catNames.includes(c) ? c : "Outros") : undefined })),
    [rows, roles, targets, defaultTarget, existing, skipFirst, cattle, catNames],
  );

  // Aplica as correções feitas na tela e recalcula a situação da linha.
  const drafts: Draft[] = useMemo(() => {
    if (!built) return [];
    return built.drafts.map((d0) => {
      // Pecuária: categoria que só existe na lavoura (Sementes, Defensivos...) vira "Outros" para revisar.
      let d = d0;
      if (cattle && !catNames.includes(d0.category)) {
        const issues = d0.issues.includes("Categoria não reconhecida") ? d0.issues : [...d0.issues, "Categoria não reconhecida"];
        d = { ...d0, category: "Outros", issues, status: d0.status === "error" ? "error" : "review" };
      }
      const e = edits[d.row];
      if (!e) return d;
      const m: Draft = { ...d, ...e };
      let issues = d.issues;
      if (e.category !== undefined) issues = issues.filter((i) => i !== "Categoria não reconhecida");
      if (e.target !== undefined) issues = issues.filter((i) => i !== "Talhão não definido" && !i.startsWith("Talhão \""));
      const hard = issues.some((i) => /^(Sem coluna|Data|Valor)/.test(i) || i === "Talhão não definido");
      const status: Draft["status"] = hard ? "error" : issues.length > 0 ? "review" : "ok";
      return { ...m, issues, status };
    });
  }, [built, edits, cattle, catNames]);

  // Marcados por padrão: tudo que não tem erro e não parece duplicado. O usuário pode mudar.
  const isChecked = (d: Draft) => d.status !== "error" && (picked[d.row] ?? !d.duplicate);
  const finalRows = drafts.filter(isChecked);
  const finalTotal = finalRows.reduce((s, d) => s + (d.amount ?? 0), 0);
  const counts = {
    ok: drafts.filter((d) => d.status === "ok").length,
    review: drafts.filter((d) => d.status === "review").length,
    error: drafts.filter((d) => d.status === "error").length,
  };

  function patch(row: number, p: Partial<Draft>) { setEdits((e) => ({ ...e, [row]: { ...e[row], ...p } })); }
  function onCheck(d: Draft, on: boolean) { setPicked((x) => ({ ...x, [d.row]: on })); }

  async function confirm() {
    if (finalRows.length === 0) return;
    setBusy(true);
    try {
      if (member) {
        const all = finalRows.map((d) => {
          const [kind, id] = (d.target as string).split(":") as ["field" | "lot" | "farm", string];
          return { target: { kind, id }, category: d.category, description: d.description || null, amount: d.amount as number, date: d.date as string };
        });
        let saved = 0;
        try {
          for (let i = 0; i < all.length; i += 100) {
            await member.save(all.slice(i, i + 100));
            saved += Math.min(100, all.length - i);
          }
        } catch (e) {
          await qc.invalidateQueries({ queryKey: ["member-entries"] }); await qc.invalidateQueries({ queryKey: ["team-results"] });
          throw new Error(`${saved > 0 ? `Entraram ${saved} de ${all.length}. ` : ""}${e instanceof Error ? e.message : "Não foi possível importar."}${saved > 0 ? " Confira os lançamentos antes de importar de novo para não duplicar." : ""}`);
        }
        await qc.invalidateQueries({ queryKey: ["member-entries"] }); await qc.invalidateQueries({ queryKey: ["team-results"] });
        toast.success(`${saved} lançamento(s) importado(s).`);
        reset();
        onOpenChange(false);
        return;
      }
      if (cattle) {
        // O servidor aceita até 100 por vez; vai em blocos e, se um falhar, diz quantos já entraram.
        const all = finalRows.map((d) => ({
          lot_id: d.target === GENERAL ? null : (d.target as string),
          property_id: d.target === GENERAL ? cattle.farmId : null,
          category: d.category,
          description: d.description || null,
          amount: d.amount as number,
          date: d.date as string,
        }));
        let saved = 0;
        try {
          for (let i = 0; i < all.length; i += 100) {
            await sendCattle({ data: { rows: all.slice(i, i + 100), source: "planilha" } });
            saved += Math.min(100, all.length - i);
          }
        } catch (e) {
          await qc.invalidateQueries({ queryKey: ["cattle"] });
          throw new Error(`${saved > 0 ? `Entraram ${saved} de ${all.length}. ` : ""}${e instanceof Error ? e.message : "Não foi possível importar."}${saved > 0 ? " Confira os lançamentos antes de importar de novo para não duplicar." : ""}`);
        }
        await qc.invalidateQueries({ queryKey: ["cattle"] });
        toast.success(`${saved} lançamento(s) importado(s).`);
        reset();
        onOpenChange(false);
        return;
      }
      const res = await send({
        data: {
          rows: finalRows.map((d) => ({
            target: d.target as string,
            category: d.category,
            description: d.description || null,
            amount: d.amount as number,
            date: d.date as string,
          })),
        },
      });
      await Promise.all([qc.invalidateQueries({ queryKey: ["costs"] }), qc.invalidateQueries({ queryKey: ["alerts"] })]);
      toast.success(`${res.lines} lançamento(s) importado(s).`);
      reset();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível importar.");
    } finally {
      setBusy(false);
    }
  }

  const colCount = Math.max(0, ...rows.slice(0, 20).map((r) => r.length));
  const headerRow = rows[0] ?? [];

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto overflow-x-hidden [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>{cattle ? "Importar custos da pecuária de planilha" : "Importar custos de planilha"}</DialogTitle>
          <DialogDescription>
            Excel (.xlsx) ou CSV. Nada é salvo até você conferir e confirmar. O arquivo é lido no seu aparelho e não é enviado.
          </DialogDescription>
        </DialogHeader>

        {sheets.length === 0 ? (
          <div
            className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${dragOver ? "border-primary bg-primary/10" : "border-primary/40 bg-primary/5"}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); onFile(e.dataTransfer.files?.[0]); }}
          >
            <FileSpreadsheet className="mx-auto mb-3 h-10 w-10 text-primary" />
            <p className="mb-1 text-base font-semibold">Escolha sua planilha de custos</p>
            <p className="mb-5 text-sm text-muted-foreground">
              Uma linha por lançamento, com data e valor. Categoria, descrição e {noun.toLowerCase()} são opcionais.{cattle ? " Sem lote, o custo vai como geral da fazenda." : ""}
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.csv,.txt,text/csv"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <Button size="lg" className="px-8 text-base font-semibold" onClick={() => fileRef.current?.click()}>
              <Upload className="mr-2 h-5 w-5" />Escolher planilha
            </Button>
            <p className="mt-3 text-xs text-muted-foreground">ou arraste o arquivo para cá · Excel (.xlsx) ou CSV · até 5 MB</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium">{fileName}</span>
              {sheets.length > 1 && (
                <Select value={String(sheetIdx)} onValueChange={(v) => loadSheet(sheets, Number(v))}>
                  <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {sheets.map((s, i) => <SelectItem key={i} value={String(i)}>Aba: {s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              <Button variant="ghost" size="sm" onClick={reset}>Trocar arquivo</Button>
            </div>

            <div className="rounded-lg border p-3">
              <p className="mb-2 text-sm font-medium">1. O que é cada coluna?</p>
              <div className="flex flex-wrap gap-3">
                {Array.from({ length: colCount }, (_, i) => (
                  <div key={i} className="w-40">
                    <p className="mb-1 truncate text-xs text-muted-foreground" title={headerRow[i]}>
                      {headerRow[i] || `Coluna ${i + 1}`}
                    </p>
                    <Select value={roles[i] ?? "ignore"} onValueChange={(v) => setRoles((r) => { const n = [...r]; for (let k = 0; k < colCount; k++) if (v !== "ignore" && n[k] === v) n[k] = "ignore"; n[i] = v as ColumnRole; return n; })}>
                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ROLE_LABEL) as ColumnRole[]).map((r) => <SelectItem key={r} value={r}>{roleLabel(r)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <Checkbox checked={skipFirst} onCheckedChange={(v) => setSkipFirst(v === true)} />
                A primeira linha é título (não importar)
              </label>
              <div className="mt-3 flex items-center gap-2 text-sm">
                <span>{member ? "Destino" : noun} quando a planilha não disser:</span>
                <Select value={defaultTarget} onValueChange={setDefaultTarget}>
                  <SelectTrigger className="h-8 w-56"><SelectValue placeholder={member ? "Escolher (opcional)" : undefined} /></SelectTrigger>
                  <SelectContent>
                    {!member && <SelectItem value={cattle ? GENERAL : "all"}>{cattle ? "Geral da fazenda (sem lote)" : "Todos (dividir pela área)"}</SelectItem>}
                    {fields.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">2. Confira os lançamentos e marque o que deseja importar</p>
              <p className="mb-2 text-sm text-muted-foreground">
                <b className="text-emerald-600">{counts.ok} prontos</b> · <b className="text-amber-700">{counts.review} para revisar</b> · <b className="text-destructive">{counts.error} com erro</b> (não serão importados). Linhas amarelas "já lançado" começam desmarcadas.
                {built?.truncated ? " · só as primeiras 1.000 linhas foram lidas" : ""}
              </p>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8"></TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead>{noun}</TableHead>
                      <TableHead className="hidden md:table-cell">Descrição</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Situação</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {drafts.map((d) => (
                      <TableRow key={d.row} className={d.status === "error" ? "bg-destructive/10" : d.duplicate ? "bg-amber-500/15" : d.status === "review" ? "bg-amber-500/10" : ""}>
                        <TableCell>
                          <Checkbox disabled={d.status === "error"} checked={isChecked(d)} onCheckedChange={(v) => onCheck(d, v === true)} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{d.date ? formatDateBR(d.date) : "-"}</TableCell>
                        <TableCell>
                          <Select value={d.category} onValueChange={(v) => patch(d.row, { category: v })}>
                            <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {catNames.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Select value={d.target ?? ""} onValueChange={(v) => patch(d.row, { target: v })}>
                            <SelectTrigger className="h-8 w-44"><SelectValue placeholder="Escolher" /></SelectTrigger>
                            <SelectContent>
                              {!member && <SelectItem value={cattle ? GENERAL : "all"}>{cattle ? "Geral da fazenda (sem lote)" : "Todos (dividir pela área)"}</SelectItem>}
                              {fields.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="hidden max-w-[10rem] truncate text-xs text-muted-foreground md:table-cell" title={d.description}>{d.description}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-medium">{d.amount !== null ? BRL.format(d.amount) : "-"}</TableCell>
                        <TableCell className="text-xs">
                          {d.issues.length === 0 ? <span className="font-medium text-emerald-600">Pronto</span> : <span className={d.status === "error" ? "font-medium text-destructive" : "font-medium text-amber-700"}>{say(d.issues.join("; "))}</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
        )}

        {sheets.length > 0 && (
          <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 flex-col gap-3 border-t bg-background px-6 py-4 sm:flex-row sm:items-center">
            <span className="text-sm sm:mr-auto">
              <b>{finalRows.length}</b> lançamento(s) selecionado(s) · <b>{BRL.format(finalTotal)}</b>
            </span>
            <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>Cancelar</Button>
            <Button size="lg" className="px-8 text-base font-semibold" disabled={busy || finalRows.length === 0} onClick={confirm}>
              {busy ? "Importando..." : `Importar ${finalRows.length} lançamento(s)`}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
