import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { UserRound, Share2, Settings, CreditCard, LogOut, CalendarClock, Hourglass } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSubscription } from "@/hooks/use-subscription";
import { FeedbackBonusButton } from "@/components/feedback-bonus";
import { daysSince, planLine, usageLabel } from "@/lib/account-summary";
import { shareApp } from "@/lib/share";

/** Botão "Minha conta" + painel com dados básicos, tempo de teste/uso, indicação e sair. */
export function AccountMenu({ onLogout, trigger }: { onLogout: () => void; trigger: (open: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const { access } = useSubscription();
  const q = useQuery({
    queryKey: ["account-info"],
    queryFn: async () => (await supabase.auth.getUser()).data.user,
    staleTime: 60_000,
    enabled: open,
  });
  const u = q.data;
  const name = String((u?.user_metadata as { name?: string } | undefined)?.name ?? "").trim();
  const plan = access ? planLine(access) : null;
  const used = usageLabel(daysSince(u?.created_at, access ? Date.parse(access.serverNow) : Date.now()));
  const close = () => setOpen(false);

  return (
    <>
      {trigger(() => setOpen(true))}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-sm">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2"><UserRound className="h-5 w-5" />Minha conta</SheetTitle>
            <SheetDescription className="sr-only">Dados da conta, tempo de uso, assinatura e indicação</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4 text-sm">
            <div>
              <p className="font-semibold">{name || "Produtor"}</p>
              <p className="break-all text-muted-foreground">{u?.email ?? "…"}</p>
            </div>
            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <CalendarClock className="mt-0.5 h-4 w-4 text-primary" />
                <div><p className="font-medium">{plan?.label ?? "…"}</p><p className="text-muted-foreground">{plan?.detail ?? ""}</p></div>
              </div>
              <div className="flex items-start gap-2">
                <Hourglass className="mt-0.5 h-4 w-4 text-primary" />
                <div><p className="font-medium">Tempo de uso</p><p className="text-muted-foreground">{used}</p></div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <FeedbackBonusButton size="default" />
              <Button variant="outline" onClick={() => { shareApp(); }}>
                <Share2 className="mr-2 h-4 w-4" />Compartilhar com amigos
              </Button>
              <Button variant="ghost" className="justify-start" asChild>
                <Link to="/configuracoes/assinatura" onClick={close}><CreditCard className="mr-2 h-4 w-4" />Assinatura</Link>
              </Button>
              <Button variant="ghost" className="justify-start" asChild>
                <Link to="/configuracoes" onClick={close}><Settings className="mr-2 h-4 w-4" />Configurações</Link>
              </Button>
              <Button variant="ghost" className="justify-start text-destructive" onClick={() => { close(); onLogout(); }}>
                <LogOut className="mr-2 h-4 w-4" />Sair
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
