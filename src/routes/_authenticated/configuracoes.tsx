import { getMyReferral } from "@/lib/referral.functions";
import { referralLink, referralWhatsappText, REFERRAL_PERCENT, REFERRAL_MAX_REWARDS } from "@/lib/referral";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ShieldAlert, Trash2, Share2 } from "lucide-react";
import { FeedbackBonusButton } from "@/components/feedback-bonus";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { exportMyData, deleteMyAccount } from "@/lib/account.functions";
import { exportFileName } from "@/lib/account-export";
import { clearMonitoringUser } from "@/lib/monitoring";
import { toUserMessage } from "@/lib/errors";
import { LEGAL_DISCLAIMER, PRIVACY_CONTACT } from "@/lib/privacy";
import { WHATSAPP_DISPLAY, whatsappUrl } from "@/lib/contact";
import { useSubscription } from "@/hooks/use-subscription";
import { CreditCard } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-errors";
import { TeamCard } from "@/components/team-card";
import { getActivities, setActivities } from "@/lib/cattle.functions";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações e privacidade — Da Porteira" },
      {
        name: "description",
        content: "Exporte seus dados da fazenda, consulte a política de privacidade e exclua sua conta do Da Porteira.",
      },
      { property: "og:title", content: "Configurações e privacidade — Da Porteira" },
      { property: "og:description", content: "Portabilidade, privacidade e exclusão de conta no Da Porteira." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [exporting, setExporting] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const payload = await exportMyData();
      // Download direto via Blob — sem persistência, sem URL pública.
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success("Exportação concluída", { description: "O arquivo JSON foi baixado no seu dispositivo." });
    } catch (err) {
      toast.error("Falha na exportação", { description: toUserMessage(err) });
    } finally {
      setExporting(false);
    }
  }

  async function handleDelete() {
    if (confirmation.trim().toUpperCase() !== "EXCLUIR") return;
    setDeleting(true);
    try {
      await deleteMyAccount({ data: { confirmation } });
      clearMonitoringUser();
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      toast.success("Conta excluída", { description: "Seus dados foram removidos do Da Porteira." });
      navigate({ to: "/", replace: true });
    } catch (err) {
      // Falha parcial não pode deixar a interface em estado inconsistente:
      // a sessão permanece válida e nada é limpo localmente.
      toast.error("Não foi possível excluir a conta", { description: toUserMessage(err) });
      setDeleting(false);
    }
  }

  const canDelete = confirmation.trim().toUpperCase() === "EXCLUIR";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Configurações e privacidade</h1>
        <p className="text-muted-foreground">Portabilidade, privacidade e encerramento da conta.</p>
      </div>

      <AccountCard />

      <SubscriptionSummaryCard />

      <ActivitiesCard />
      <TeamCard />
      <ShareCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" /> Exportar meus dados
          </CardTitle>
          <CardDescription>
            Baixe um arquivo JSON estruturado com perfil, propriedades, talhões, custos, preços, diagnósticos,
            cenários, alertas e conversas com o Consultor IA. O arquivo é gerado sob demanda e entregue apenas a você —
            não fica armazenado em nenhum servidor.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={handleExport} disabled={exporting}>
            {exporting ? "Gerando arquivo..." : "Exportar meus dados"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Documentos e contato</CardTitle>
          <CardDescription>{LEGAL_DISCLAIMER}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            <Link to="/privacidade" className="-my-3 inline-block py-3 text-primary underline">
              Política de Privacidade
            </Link>{" "}
            ·{" "}
            <Link to="/termos" className="-my-3 inline-block py-3 text-primary underline">
              Termos de Uso
            </Link>
          </p>
          <p className="text-muted-foreground">
            Suporte por WhatsApp:{" "}
            <a className="text-primary underline" href={whatsappUrl()} target="_blank" rel="noopener noreferrer">{WHATSAPP_DISPLAY}</a>
          </p>
          <p className="text-muted-foreground">Contato para privacidade: {PRIVACY_CONTACT}</p>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="h-5 w-5" /> Excluir minha conta
          </CardTitle>
          <CardDescription>
            A exclusão da conta removerá permanentemente seus dados do Da Porteira: propriedades, talhões, custos,
            preços, diagnósticos, cenários, alertas e conversas com o Consultor IA. Esta ação não pode ser desfeita.
            Registros técnicos de auditoria são mantidos de forma anonimizada, sem vínculo com você.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Label htmlFor="confirm-delete">
            Para confirmar, digite <strong>EXCLUIR</strong>
          </Label>
          <Input
            id="confirm-delete"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            placeholder="EXCLUIR"
            autoComplete="off"
          />
          <Button variant="destructive" onClick={handleDelete} disabled={!canDelete || deleting}>
            <Trash2 className="mr-2 h-4 w-4" />
            {deleting ? "Excluindo..." : "Excluir minha conta permanentemente"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/** Resumo do acesso; o detalhe fica em /configuracoes/assinatura. */
function SubscriptionSummaryCard() {
  const { access, isLoading } = useSubscription();
  const label = !access
    ? "Carregando…"
    : access.planCode === "partner"
      ? "Conta parceira — acesso total"
    : access.planCode === "admin"
      ? "Administrador — acesso total"
      : access.isTrial
      ? `Teste gratuito — ${access.trialDaysRemaining === 1 ? "1 dia restante" : `${access.trialDaysRemaining} dias restantes`}`
      : access.accessLevel === "full"
        ? "Plano Pro — ativo"
        : "Sem acesso premium";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="h-5 w-5" /> Assinatura
        </CardTitle>
        <CardDescription>{isLoading ? "Carregando seu status…" : label}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" asChild>
          <Link to="/configuracoes/assinatura">Ver assinatura</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function ActivitiesCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["activities"], queryFn: () => getActivities() });
  const [busy, setBusy] = useState(false);
  const lavoura = q.data?.lavoura !== false;
  const pecuaria = q.data?.pecuaria === true;

  async function change(next: { lavoura: boolean; pecuaria: boolean }) {
    setBusy(true);
    try {
      await setActivities({ data: next });
      await qc.invalidateQueries({ queryKey: ["activities"] });
      toast.success("Atividades atualizadas. O menu já mudou.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Atividades da fazenda</CardTitle>
        <CardDescription>Mostre no menu só o que você usa. Os seus dados não são apagados ao desligar.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-medium">Plantio (lavoura)</p>
            <p className="text-sm text-muted-foreground">Talhões, custos por área, preços das culturas e simulador.</p>
          </div>
          <Switch checked={lavoura} disabled={busy || q.isLoading || (lavoura && !pecuaria)} onCheckedChange={(v) => change({ lavoura: v, pecuaria })} aria-label="Ligar o plantio" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-medium">Pecuária (cria, recria e engorda)</p>
            <p className="text-sm text-muted-foreground">Lotes, custos, vendas, baixas, nascimentos e estoque por idade.</p>
          </div>
          <Switch checked={pecuaria} disabled={busy || q.isLoading || (pecuaria && !lavoura)} onCheckedChange={(v) => change({ lavoura, pecuaria: v })} aria-label="Ligar a pecuária" />
        </div>
        <p className="text-xs text-muted-foreground">Pelo menos uma atividade fica ligada.</p>
      </CardContent>
    </Card>
  );
}

function AccountCard() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["account-info"],
    queryFn: async () => (await supabase.auth.getUser()).data.user,
    staleTime: 60_000,
  });
  const u = q.data;
  const currentName = String((u?.user_metadata as { name?: string } | undefined)?.name ?? "");
  const [editName, setEditName] = useState(false);
  const [nameTxt, setNameTxt] = useState("");
  const [editPw, setEditPw] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [saving, setSaving] = useState(false);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const name = nameTxt.trim();
    if (!name) { toast.error("Informe o nome."); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ data: { name } });
    setSaving(false);
    if (error) { toast.error(toUserMessage(error)); return; }
    await qc.invalidateQueries({ queryKey: ["account-info"] });
    setEditName(false);
    toast.success("Nome atualizado");
  }

  async function savePw(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD_LENGTH) { toast.error(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`); return; }
    if (pw !== pw2) { toast.error("As senhas não são iguais."); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setSaving(false);
    if (error) { toast.error(toUserMessage(error)); return; }
    setPw(""); setPw2(""); setEditPw(false);
    toast.success("Senha alterada");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Minha conta</CardTitle>
        <CardDescription>Os dados com que você entrou no app.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="space-y-1">
          <p><span className="text-muted-foreground">Nome: </span><span className="font-medium">{currentName || (q.isLoading ? "Carregando..." : "—")}</span></p>
          <p><span className="text-muted-foreground">E-mail: </span><span className="font-medium">{u?.email ?? (q.isLoading ? "Carregando..." : "—")}</span></p>
          {u?.created_at && <p><span className="text-muted-foreground">Conta criada em: </span>{new Date(u.created_at).toLocaleDateString("pt-BR")}</p>}
        </div>

        {editName ? (
          <form onSubmit={saveName} className="space-y-2 rounded-md border p-3">
            <Label htmlFor="acc-name">Nome</Label>
            <Input id="acc-name" value={nameTxt} onChange={(e) => setNameTxt(e.target.value)} autoComplete="name" required />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving}>{saving ? "Salvando…" : "Salvar nome"}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditName(false)}>Cancelar</Button>
            </div>
          </form>
        ) : editPw ? (
          <form onSubmit={savePw} className="space-y-2 rounded-md border p-3">
            <Label htmlFor="acc-pw">Nova senha</Label>
            <Input id="acc-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" required />
            <Label htmlFor="acc-pw2">Repita a nova senha</Label>
            <Input id="acc-pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" required />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving}>{saving ? "Salvando…" : "Trocar senha"}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditPw(false)}>Cancelar</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { setNameTxt(currentName); setEditName(true); }}>Editar nome</Button>
            <Button size="sm" variant="outline" onClick={() => setEditPw(true)}>Trocar senha</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ShareCard() {
  const q = useQuery({ queryKey: ["my-referral"], queryFn: () => getMyReferral(), staleTime: 60_000 });
  const r = q.data;
  const link = r ? referralLink(r.code) : null;
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); toast.success("Link copiado."); } catch { toast.error("Não consegui copiar. Segure o link para copiar."); }
  };
  const send = async () => {
    if (!link) return;
    const text = referralWhatsappText(link);
    try {
      if (navigator.share) { await navigator.share({ title: "Da Porteira", text }); return; }
    } catch (e) { if ((e as Error).name === "AbortError") return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Indique e ganhe</CardTitle>
        <CardDescription>
          Cada amigo que testar e assinar o plano pago dá a você {REFERRAL_PERCENT}% de desconto em 1 mensalidade (até {REFERRAL_MAX_REWARDS} descontos).
          O desconto entra sozinho na sua próxima cobrança.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {q.isLoading ? <p className="text-muted-foreground">Carregando seu link…</p> : q.isError || !link ? (
          <p className="text-muted-foreground">Não foi possível carregar seu link agora. Tente de novo mais tarde.</p>
        ) : (
          <>
            <p className="break-all rounded-md border bg-muted/40 p-2 font-mono text-xs select-all">{link}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={send}><Share2 className="mr-2 h-4 w-4" />Enviar pelo WhatsApp</Button>
              <Button variant="outline" onClick={copy}>Copiar link</Button>
              <FeedbackBonusButton size="default" variant="outline" />
            </div>
            <p className="text-muted-foreground">
              Amigos que entraram: <strong>{r?.invited}</strong> · Já assinaram: <strong>{r?.paid}</strong> · Descontos recebidos: <strong>{r?.rewarded}</strong>
              {(r?.waiting ?? 0) > 0 ? ` · Aguardando você assinar: ${r?.waiting}` : ""}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
