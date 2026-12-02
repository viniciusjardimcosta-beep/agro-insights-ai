import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, MessageCircle, Pencil, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { getSummaryPref, setSummaryPref } from "@/lib/summary.functions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  cancelTeamInvite, createTeamInvite, getTeamActivity, getTeamOverview, removeTeamMember, updateTeamMember,
  type TeamInvite, type TeamMember,
} from "@/lib/team.functions";
import {
  ACTIVE_PERMISSIONS, PERMISSIONS, PERMISSION_INFO, PROFILES, PROFILE_INFO, inviteLink, inviteWhatsappText,
  normalizePerms, profilePerms, scopeLabel, type Permission, type TeamProfile,
} from "@/lib/team";
import { toUserMessage } from "@/lib/errors";
import { BRL } from "@/lib/calc";

type Editing = { mode: "new" } | { mode: "edit"; member: TeamMember } | null;

function profileLabel(p: string) {
  return PROFILE_INFO[p as TeamProfile]?.label ?? p;
}

export function TeamCard() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Editing>(null);
  const [created, setCreated] = useState<{ name: string; link: string } | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);

  const overview = useQuery({ queryKey: ["team-overview"], queryFn: () => getTeamOverview(), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ["team-overview"] });

  const cancel = useMutation({
    mutationFn: (id: string) => cancelTeamInvite({ data: { id } }),
    onSuccess: () => { toast.success("Convite cancelado"); refresh(); },
    onError: (e) => toast.error("Não foi possível cancelar", { description: toUserMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeTeamMember({ data: { id } }),
    onSuccess: () => { toast.success("Pessoa removida da equipe"); setRemoving(null); refresh(); },
    onError: (e) => toast.error("Não foi possível remover", { description: toUserMessage(e) }),
  });

  const data = overview.data;
  const used = data ? data.members.length + data.invites.length : 0;
  const full = !!data && used >= data.seat_limit;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Equipe</CardTitle>
        <CardDescription>
          Dê acesso ao seu funcionário, com login próprio, só para o que você quiser: lançar custos, vendas e mais.
          Quem lança fica identificado em cada lançamento. Assinatura, equipe e exclusão da conta são sempre só seus.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {overview.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {overview.isError && (
          <p className="text-sm text-muted-foreground">{toUserMessage(overview.error)}</p>
        )}
        {data && (
          <>
            <p className="text-sm text-muted-foreground">
              {used} de {data.seat_limit} vagas usadas no seu plano.
            </p>

            {data.members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.name} <Badge variant="secondary" className="ml-1">{profileLabel(m.profile)}</Badge></p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                  {data.farms.length > 1 && <p className="truncate text-xs text-muted-foreground">{scopeLabel(m.property_ids, data.farms)}</p>}
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => setEditing({ mode: "edit", member: m })}>
                    <Pencil className="mr-1 h-4 w-4" /> Permissões
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Remover ${m.name}`} onClick={() => setRemoving(m)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}

            {data.invites.map((i: TeamInvite) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{i.name} <Badge variant="outline" className="ml-1">Convite pendente</Badge></p>
                  <p className="text-xs text-muted-foreground">
                    {profileLabel(i.profile)}{data.farms.length > 1 ? ` · ${scopeLabel(i.property_ids, data.farms)}` : ""} · vale até {new Date(i.expires_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => cancel.mutate(i.id)} disabled={cancel.isPending}>
                  Cancelar convite
                </Button>
              </div>
            ))}

            {data.members.length === 0 && data.invites.length === 0 && (
              <p className="text-sm text-muted-foreground">Ninguém na equipe ainda.</p>
            )}

            {data.members.length > 0 && <ActivityBlock />}
            {data.members.length > 0 && <SummaryToggle />}

            <Button onClick={() => setEditing({ mode: "new" })} disabled={full}>
              <UserPlus className="mr-2 h-4 w-4" /> Convidar pessoa
            </Button>
            {full && (
              <p className="text-xs text-muted-foreground">
                Vagas esgotadas. Remova alguém ou cancele um convite para convidar outra pessoa. Mais vagas: fale com a gente.
              </p>
            )}
          </>
        )}
      </CardContent>

      {editing && (
        <MemberDialog
          key={editing.mode === "edit" ? editing.member.id : "new"}
          editing={editing}
          farms={data?.farms ?? []}
          onClose={() => setEditing(null)}
          onInvite={(name, link) => { setEditing(null); setCreated({ name, link }); refresh(); }}
          onSaved={() => { setEditing(null); toast.success("Permissões atualizadas"); refresh(); }}
        />
      )}

      <Dialog open={!!created} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Convite pronto</DialogTitle>
            <DialogDescription>
              Mande para {created?.name}. O link vale 7 dias e serve para uma pessoa só. Ela cria a conta (com um e-mail
              que ainda não tenha cadastro no AgroIntel) e já entra na sua equipe.
            </DialogDescription>
          </DialogHeader>
          {created && (
            <>
              <Input readOnly value={created.link} onFocus={(e) => e.currentTarget.select()} aria-label="Link do convite" />
              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  variant="outline"
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(created.link); toast.success("Link copiado"); }
                    catch { toast.error("Copie manualmente: toque no link e segure."); }
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" /> Copiar link
                </Button>
                <Button
                  onClick={() =>
                    window.open(`https://wa.me/?text=${encodeURIComponent(inviteWhatsappText(created.name, created.link))}`, "_blank", "noopener")
                  }
                >
                  <MessageCircle className="mr-2 h-4 w-4" /> Enviar pelo WhatsApp
                </Button>
              </DialogFooter>
              <p className="text-xs text-muted-foreground">
                Esta é a única vez que o link aparece. Se perder, cancele o convite e crie outro.
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              A pessoa perde o acesso na hora. Os lançamentos que ela fez continuam na sua conta.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && remove.mutate(removing.id)}>Remover</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function ActivityBlock() {
  const q = useQuery({ queryKey: ["team-activity"], queryFn: () => getTeamActivity(), staleTime: 60_000 });
  const rows = q.data ?? [];
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg bg-muted/50 p-3 text-sm">
      <p className="mb-1 font-medium">O que a equipe lançou nos últimos 7 dias</p>
      <ul className="space-y-1">
        {rows.map((a) => (
          <li key={a.name} className="text-muted-foreground">
            <span className="font-medium text-foreground">{a.name}</span>:{" "}
            {a.costs_count + a.sales_count === 0
              ? "nada lançado"
              : [
                  a.costs_count > 0 ? `${a.costs_count} ${a.costs_count === 1 ? "custo" : "custos"} (${BRL.format(a.costs_amount)})` : null,
                  a.sales_count > 0 ? `${a.sales_count} ${a.sales_count === 1 ? "venda" : "vendas"} (${BRL.format(a.sales_amount)})` : null,
                ].filter(Boolean).join(" e ")}
            {a.last_at ? ` · último em ${new Date(a.last_at).toLocaleDateString("pt-BR")}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MemberDialog({
  editing, farms, onClose, onInvite, onSaved,
}: {
  editing: NonNullable<Editing>;
  farms: { id: string; name: string }[];
  onClose: () => void;
  onInvite: (name: string, link: string) => void;
  onSaved: () => void;
}) {
  const member = editing.mode === "edit" ? editing.member : null;
  const [name, setName] = useState(member?.name ?? "");
  const [profile, setProfile] = useState<TeamProfile>((member?.profile as TeamProfile) ?? "lancador");
  const [perms, setPerms] = useState<Permission[]>(
    member ? (member.permissions as Permission[]) : profilePerms("lancador"),
  );

  // null = todas as fazendas
  const [props, setProps] = useState<string[] | null>(member?.property_ids && member.property_ids.length > 0 ? member.property_ids : null);
  function toggleFarm(id: string, on: boolean) {
    const base = props ?? [];
    const next = on ? [...new Set([...base, id])] : base.filter((x) => x !== id);
    setProps(next.length === 0 ? [] : next);
  }

  function pickProfile(p: TeamProfile) {
    setProfile(p);
    if (p !== "personalizado") setPerms(profilePerms(p));
  }
  function toggle(p: Permission, on: boolean) {
    const next = new Set(perms);
    if (on) next.add(p); else next.delete(p);
    // Mexeu em uma caixa: vira personalizado. Dependências são completadas ao salvar.
    setProfile("personalizado");
    setPerms([...next]);
  }

  const save = useMutation({
    mutationFn: async () => {
      const permissions = normalizePerms(perms);
      if (member) {
        await updateTeamMember({ data: { id: member.id, name, profile, permissions, property_ids: props } });
        return null;
      }
      const { token } = await createTeamInvite({ data: { name, profile, permissions, property_ids: props } });
      return inviteLink(window.location.origin, token);
    },
    onSuccess: (link) => (link ? onInvite(name.trim(), link) : onSaved()),
    onError: (e) => toast.error("Não foi possível salvar", { description: toUserMessage(e) }),
  });

  const canSave = name.trim().length > 0 && perms.length > 0 && !(props !== null && props.length === 0) && !save.isPending;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{member ? `Permissões de ${member.name}` : "Convidar pessoa"}</DialogTitle>
          <DialogDescription>Escolha um perfil pronto ou marque o que a pessoa pode fazer.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="team-name">Nome</Label>
            <Input id="team-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ex.: João (vaqueiro)" />
          </div>

          <div className="space-y-2">
            <Label>Perfil</Label>
            <div className="grid gap-2">
              {PROFILES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => pickProfile(p)}
                  className={`rounded-lg border p-3 text-left text-sm ${profile === p ? "border-primary bg-primary/5" : ""}`}
                  aria-pressed={profile === p}
                >
                  <span className="font-medium">{PROFILE_INFO[p].label}</span>
                  <span className="block text-xs text-muted-foreground">{PROFILE_INFO[p].hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>O que a pessoa pode fazer</Label>
            {PERMISSIONS.map((p) => {
              const soon = !ACTIVE_PERMISSIONS.includes(p);
              return (
                <label key={p} className="flex items-start gap-3 rounded-md p-1 text-sm">
                  <Checkbox className="mt-0.5" checked={perms.includes(p)} onCheckedChange={(v) => toggle(p, v === true)} />
                  <span>
                    <span className="font-medium">{PERMISSION_INFO[p].label}</span>
                    {soon && <Badge variant="outline" className="ml-2">em breve</Badge>}
                    <span className="block text-xs text-muted-foreground">{PERMISSION_INFO[p].hint}</span>
                  </span>
                </label>
              );
            })}
            <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">
              Atenção: quem vê todos os lançamentos enxerga os valores e consegue somar. Para a pessoa só lançar, deixe
              essa opção desmarcada.
            </p>
          </div>
          {farms.length > 1 && (
            <div className="space-y-2">
              <Label>Onde a pessoa pode lançar</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant={props === null ? "default" : "outline"} onClick={() => setProps(null)}>Todas as fazendas</Button>
                <Button type="button" variant={props !== null ? "default" : "outline"} onClick={() => setProps(props ?? [])}>Só em algumas</Button>
              </div>
              {props !== null && (
                <div className="space-y-1 rounded-lg border p-2">
                  {farms.map((f) => (
                    <label key={f.id} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={props.includes(f.id)} onCheckedChange={(v) => toggleFarm(f.id, v === true)} />
                      {f.name}
                    </label>
                  ))}
                  {props.length === 0 && <p className="text-xs text-destructive">Marque pelo menos uma fazenda.</p>}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Limitada a algumas fazendas, a pessoa só enxerga e lança nelas. Preços e resultados da conta toda ficam fora do alcance dela.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} disabled={!canSave}>
            {save.isPending ? "Salvando…" : member ? "Salvar" : "Criar convite"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


function SummaryToggle() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["summary-pref"], queryFn: () => getSummaryPref(), retry: false });
  const set = useMutation({
    mutationFn: (enabled: boolean) => setSummaryPref({ data: { enabled } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["summary-pref"] }); toast.success(r.enabled ? "Resumo diário ligado." : "Resumo diário desligado."); },
    onError: (e) => toast.error("Não foi possível salvar", { description: toUserMessage(e) }),
  });
  if (!q.data?.available) return null;
  return (
    <label className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm">
      <span>
        <span className="font-medium">Resumo diário por e-mail</span>
        <span className="block text-xs text-muted-foreground">Todo dia de manhã, quem lançou o quê no dia anterior. Só chega se houve lançamentos. Você cancela quando quiser.</span>
      </span>
      <Switch checked={q.data.enabled} disabled={set.isPending} onCheckedChange={(v) => set.mutate(v)} aria-label="Resumo diário por e-mail" />
    </label>
  );
}
