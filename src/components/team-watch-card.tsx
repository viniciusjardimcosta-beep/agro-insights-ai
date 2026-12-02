import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BRL } from "@/lib/calc";
import { toUserMessage } from "@/lib/errors";
import { getTeamWatch, revokeTeamEntry, type TeamWatchEntry } from "@/lib/team-watch.functions";
import { removeTeamMember } from "@/lib/team.functions";

const KEY = "agrointel:equipe-visto";
const readSeen = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const writeSeen = (iso: string) => { try { localStorage.setItem(KEY, iso); } catch { /* sem armazenamento: aparece de novo, sem problema */ } };

const KIND: Record<TeamWatchEntry["kind"], string> = { cost: "Custo", cattle_cost: "Custo (gado)", crop_sale: "Venda de safra", cattle_sale: "Venda de gado", cattle_loss: "Baixa" };
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Mostra ao dono, ao abrir o app, o que a equipe lançou desde a última visita, com opção de desfazer. */
export function TeamWatchCard() {
  const qc = useQueryClient();
  const [since] = useState<string | undefined>(() => readSeen() ?? new Date(Date.now() - 2 * 86_400_000).toISOString());
  const [hidden, setHidden] = useState(false);
  const [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ["team-watch", since], queryFn: () => getTeamWatch({ data: { since } }), retry: false, staleTime: 30_000 });

  const revoke = useMutation({
    mutationFn: (e: TeamWatchEntry) => revokeTeamEntry({ data: { kind: e.kind, id: e.id } }),
    onSuccess: () => { toast.success("Lançamento desfeito."); qc.invalidateQueries(); },
    onError: (e) => toast.error("Não foi possível desfazer", { description: toUserMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: (row: string) => removeTeamMember({ data: { id: row } }),
    onSuccess: () => { toast.success("Acesso removido. Os lançamentos da pessoa continuam na conta."); qc.invalidateQueries(); },
    onError: (e) => toast.error("Não foi possível remover", { description: toUserMessage(e) }),
  });

  const data = q.data;
  if (hidden || !data || data.entries.length === 0) return null;
  const shown = all ? data.entries : data.entries.slice(0, 5);
  const people = [...new Map(data.entries.map((e) => [e.member_row, e.by])).entries()];

  return (
    <Card className="border-primary/30">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" /> A equipe lançou desde a sua última visita</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="divide-y">
          {shown.map((e) => (
            <li key={`${e.kind}:${e.id}`} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate"><span className="font-medium">{e.by}</span> · {KIND[e.kind]}: {e.title}</p>
                <p className="text-xs text-muted-foreground">{e.where ? `${e.where} · ` : ""}{when(e.created_at)}{e.amount > 0 ? ` · ${BRL.format(e.amount)}` : ""}</p>
              </div>
              <Button size="sm" variant="ghost" className="shrink-0 text-destructive" disabled={revoke.isPending}
                onClick={() => { if (confirm(`Desfazer este lançamento de ${e.by}? Ele será apagado da conta.`)) revoke.mutate(e); }}>
                Desfazer
              </Button>
            </li>
          ))}
        </ul>
        {data.entries.length > 5 && (
          <Button size="sm" variant="link" className="h-11 px-0" onClick={() => setAll((v) => !v)}>{all ? "Mostrar menos" : `Ver todos (${data.entries.length}${data.more ? "+" : ""})`}</Button>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <Button size="sm" onClick={() => { writeSeen(new Date().toISOString()); setHidden(true); }}>Ok, vi tudo</Button>
          {people.map(([row, name]) => (
            <Button key={row} size="sm" variant="outline" disabled={remove.isPending}
              onClick={() => { if (confirm(`Remover o acesso de ${name}? A pessoa deixa de entrar na conta; o que já lançou continua.`)) remove.mutate(row); }}>
              Remover acesso de {name.split(" ")[0]}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
