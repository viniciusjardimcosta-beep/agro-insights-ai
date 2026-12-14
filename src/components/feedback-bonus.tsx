import { useState } from "react";
import { Gift, Loader2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useSubscription } from "@/hooks/use-subscription";
import { getMyFeedback, submitFeedback } from "@/lib/feedback.functions";
import { BONUS_DAYS, QUESTIONS, validateAnswers, visibleQuestions, type Answers } from "@/lib/feedback";
import { parseMoney } from "@/lib/cost-import";

/** Pode ganhar os dias? Só quem está no teste (nunca assinou), ainda não respondeu e o questionário existe nesta conta. */
export function useFeedbackOffer() {
  const { access } = useSubscription();
  const q = useQuery({ queryKey: ["my-feedback"], queryFn: () => getMyFeedback(), staleTime: 300_000 });
  const eligible = !!access && access.planCode === "trial" && !!q.data?.available && !q.data.answered;
  return { eligible };
}

export function FeedbackBonusButton({ size = "sm", variant = "default", label }: { size?: "sm" | "default"; variant?: "default" | "outline"; label?: string }) {
  const { eligible } = useFeedbackOffer();
  const [open, setOpen] = useState(false);
  if (!eligible) return null;
  return (
    <>
      <Button size={size} variant={variant} onClick={() => setOpen(true)}>
        <Gift className="mr-2 h-4 w-4" />{label ?? `Responder e ganhar +${BONUS_DAYS} dias`}
      </Button>
      <FeedbackBonusDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

function FeedbackBonusDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const send = useServerFn(submitFeedback);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ granted: boolean; trialEndsAt: string | null } | null>(null);

  const set = (id: string, v: string | string[] | number) => { setAnswers((a) => ({ ...a, [id]: v })); setErrors((e) => { const n = { ...e }; delete n[id]; return n; }); };

  async function submit() {
    const e = validateAnswers(answers);
    setErrors(e);
    if (Object.keys(e).length > 0) { toast.error("Falta responder algumas perguntas."); return; }
    setBusy(true);
    try {
      const r = await send({ data: { answers } });
      await Promise.all([qc.invalidateQueries({ queryKey: ["subscription"] }), qc.invalidateQueries({ queryKey: ["my-feedback"] })]);
      setDone({ granted: r.granted, trialEndsAt: r.trialEndsAt });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && done) setDone(null); onOpenChange(v); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>Obrigado!</DialogTitle>
              <DialogDescription>
                {done.granted
                  ? `Seu teste grátis foi estendido${done.trialEndsAt ? ` até ${new Date(done.trialEndsAt).toLocaleDateString("pt-BR")}` : ` por mais ${BONUS_DAYS} dias`}. Suas respostas ajudam a melhorar o app.`
                  : "Suas respostas foram recebidas e ajudam a melhorar o app."}
              </DialogDescription>
            </DialogHeader>
            <Button onClick={() => onOpenChange(false)}>Fechar</Button>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Ganhe +{BONUS_DAYS} dias de teste grátis</DialogTitle>
              <DialogDescription>
                São umas {visibleQuestions(answers).length} perguntas rápidas (uns 3 minutos). Você pode fechar e voltar depois: os {BONUS_DAYS} dias contam a partir do momento em que enviar. As respostas são usadas só para melhorar o Da Porteira.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-5">
              {visibleQuestions(answers).map((q, i) => (
                <div key={q.id} className="space-y-2">
                  <Label className="text-base font-medium leading-snug">{i + 1}. {q.label}{q.required ? "" : ""}</Label>
                  {q.kind === "single" && (
                    <div className="grid gap-2">
                      {q.options!.map((o) => (
                        <Button key={o} type="button" variant={answers[q.id] === o ? "default" : "outline"} className="h-auto min-h-11 justify-start whitespace-normal text-left" onClick={() => set(q.id, o)}>{o}</Button>
                      ))}
                    </div>
                  )}
                  {q.kind === "multi" && (
                    <div className="grid gap-2">
                      {q.options!.map((o) => {
                        const cur = (answers[q.id] as string[] | undefined) ?? [];
                        const on = cur.includes(o);
                        return (
                          <label key={o} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 text-sm">
                            <Checkbox checked={on} onCheckedChange={(v) => set(q.id, v === true ? [...cur, o] : cur.filter((x) => x !== o))} />
                            {o}
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {q.kind === "scale" && (
                    <div>
                      <div className="flex flex-wrap gap-2">
                        {Array.from({ length: (q.max ?? 10) - (q.min ?? 0) + 1 }, (_, k) => (q.min ?? 0) + k).map((n) => (
                          <Button key={n} type="button" size="sm" className="h-11 w-11" variant={answers[q.id] === n ? "default" : "outline"} onClick={() => set(q.id, n)}>{n}</Button>
                        ))}
                      </div>
                      <p className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{q.minLabel}</span><span>{q.maxLabel}</span></p>
                    </div>
                  )}
                  {q.kind === "number" && (
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground">R$</span>
                      <Input inputMode="decimal" className="w-40" placeholder={q.placeholder} defaultValue={typeof answers[q.id] === "number" ? String(answers[q.id]).replace(".", ",") : ""}
                        onChange={(e) => { const n = parseMoney(e.target.value); if (e.target.value.trim() === "" || n === null) setAnswers((a) => { const c = { ...a }; delete c[q.id]; return c; }); else set(q.id, n); }} />
                    </div>
                  )}
                  {q.kind === "text" && (
                    <Input value={(answers[q.id] as string | undefined) ?? ""} maxLength={600} placeholder={q.placeholder} onChange={(e) => set(q.id, e.target.value)} />
                  )}
                  {errors[q.id] && <p className="text-sm text-destructive">{errors[q.id]}</p>}
                </div>
              ))}
              <Button className="w-full" size="lg" disabled={busy} onClick={submit}>
                {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Enviando...</> : `Enviar e ganhar +${BONUS_DAYS} dias`}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
