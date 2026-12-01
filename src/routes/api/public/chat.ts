import { todayBR } from "@/lib/format-pt";
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { createAiModel } from "@/lib/ai-model.server";
import { cattleSummaryText } from "@/lib/cattle";
import { aggregateFarm, BRL, NUM, cropsMissingPrice, excludedReason, hasRevenueFields, latestPriceByCrop } from "@/lib/calc";
import {
  AI_TIMEOUT_MESSAGE,
  CHAT_LIMITS,
  RATE_LIMIT_MESSAGE,
  TOO_LONG_MESSAGE,
  checkRateLimit,
  recordUsage,
} from "@/lib/rate-limit.server";
import { createCorrelationId, recordAuditEvent, startTimer } from "@/lib/audit.server";
import { ERROR_CODES } from "@/lib/errors";
import { fetchAll } from "@/lib/db-utils";

function messageText(m: UIMessage): string {
  return (m.parts ?? [])
    .map((p) => (p.type === "text" ? (p as { text: string }).text : ""))
    .join("");
}

type Body = { messages?: unknown; threadId?: string; farmId?: string | null };

/** "Custos por categoria em cada talhão: T1 (Adubo R$ 214.400; Diesel R$ 100); T2 (...)" — valores exatos lançados. */
function costsByFieldCategoryText(fields: { id: string; name: string }[], costs: { field_id: string; category: string; amount: number }[]): string {
  const rows = fields.map((f) => {
    const m = new Map<string, number>();
    for (const c of costs) if (c.field_id === f.id) m.set(c.category, (m.get(c.category) ?? 0) + Number(c.amount || 0));
    if (m.size === 0) return `${f.name} (nenhum custo lançado)`;
    return `${f.name} (${[...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${BRL.format(v)}`).join("; ")})`;
  });
  return `Custos por categoria em cada talhão (valores exatos lançados): ${rows.join(" | ")}`;
}

/** "Custos por categoria: Fertilizantes R$ 12.600,00 (37%); ..." — ordenado do maior para o menor. */
function costsByCategoryText(costs: { category: string; amount: number }[], outside: { name: string; costs: { category: string; amount: number }[] }[] = []): string {
  const by = new Map<string, number>();
  for (const c of costs) by.set(c.category, (by.get(c.category) ?? 0) + Number(c.amount || 0));
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return "Custos por categoria: nenhum custo lançado.";
  const rows = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([cat, v]) => `${cat} ${BRL.format(v)} (${Math.round((v / total) * 100)}%)`);
  const out = outside.filter((o) => o.costs.length > 0).map((o) => {
    const m = new Map<string, number>();
    for (const c of o.costs) m.set(c.category, (m.get(c.category) ?? 0) + Number(c.amount || 0));
    return `${o.name} (${[...m.entries()].map(([k, v]) => `${k} ${BRL.format(v)}`).join(", ")})`;
  });
  return `Custos por categoria, só dos talhões dentro do cálculo (total ${BRL.format(total)}): ${rows.join("; ")}${out.length ? `. Fora do cálculo, NÃO incluídos nos percentuais: ${out.join("; ")}` : ""}`;
}

export const Route = createFileRoute("/api/public/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
          return new Response("Backend não configurado", { status: 500 });
        }
        const ai = createAiModel();
        if ("error" in ai) {
          return new Response(ai.error, { status: 500 });
        }

        const authHeader = request.headers.get("authorization");
        if (!authHeader?.startsWith("Bearer ")) {
          return new Response("Não autenticado", { status: 401 });
        }
        const token = authHeader.slice(7);

        const body = (await request.json()) as Body;
        const { messages, threadId } = body;
        // Fazenda escolhida no topo do app (null/ausente = todas as fazendas).
        const farmId = typeof body.farmId === "string" && /^[0-9a-fA-F-]{8,64}$/.test(body.farmId) ? body.farmId : null;
        if (!Array.isArray(messages) || !threadId) {
          return new Response("Requisição inválida", { status: 400 });
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: claims } = await supabase.auth.getClaims(token);
        const userId = claims?.claims?.sub;
        if (!userId) return new Response("Token inválido", { status: 401 });

        const uiMessages = messages as UIMessage[];

        // Correlaciona started → (rate_limited | timeout | failed) → completed.
        const correlationId = createCorrelationId();
        const elapsed = startTimer();
        await recordAuditEvent(supabase, {
          eventType: "ai_request_started",
          status: "started",
          entityType: "ai_thread",
          entityId: threadId,
          correlationId,
          metadata: { source: "consultor" },
        });

        // Entitlement comercial ANTES de qualquer custo ou consumo de quota.
        {
          const { getSubscriptionAccess } = await import("@/lib/subscription.server");
          const { hasEntitlement, blockedMessage, blockedReason, FEATURES } = await import(
            "@/lib/entitlements"
          );
          const access = await getSubscriptionAccess(supabase);
          if (!hasEntitlement(access, FEATURES.AI_CONSULTANT)) {
            await recordAuditEvent(supabase, {
              eventType: "subscription_access_denied",
              status: "blocked",
              entityType: "ai_thread",
              entityId: threadId,
              correlationId,
              metadata: {
                error_code: blockedReason(access),
                http_status: 402,
                operation: FEATURES.AI_CONSULTANT,
              },
            });
            // 402 é distinto de 429 (rate limit) — nenhuma quota foi consumida.
            return new Response(blockedMessage(access), { status: 402 });
          }
        }

        // Tamanho máximo da mensagem do usuário — validado antes de qualquer custo.
        const lastUser = [...uiMessages].reverse().find((m) => m.role === "user");
        if (lastUser && messageText(lastUser).length > CHAT_LIMITS.maxUserMessageChars) {
          await recordAuditEvent(supabase, {
            eventType: "ai_request_failed",
            status: "failure",
            entityType: "ai_thread",
            entityId: threadId,
            correlationId,
            metadata: { error_code: ERROR_CODES.AI_MESSAGE_TOO_LONG, http_status: 413 },
          });
          return new Response(TOO_LONG_MESSAGE, { status: 413 });
        }

        // Rate limit atômico (30/h, 120/dia). Se excedido, o modelo NÃO é chamado.
        const limit = await checkRateLimit(supabase, "ai_message");
        if (!limit.allowed) {
          await recordAuditEvent(supabase, {
            eventType: "ai_rate_limited",
            status: "blocked",
            entityType: "ai_thread",
            entityId: threadId,
            correlationId,
            metadata: {
              error_code: ERROR_CODES.AI_RATE_LIMITED,
              http_status: 429,
              scope: limit.scope ?? "hour",
            },
          });
          return new Response(RATE_LIMIT_MESSAGE, { status: 429 });
        }

        // Verify thread ownership
        const { data: thread } = await supabase
          .from("ai_threads")
          .select("id, title")
          .eq("id", threadId)
          .maybeSingle();
        if (!thread) return new Response("Conversa não encontrada", { status: 404 });

        // Load farm snapshot
        // Paginado: o Supabase limita 1000 linhas por consulta.
        const [props, fields, costs, prices] = await Promise.all([
          fetchAll((f, t) =>
            supabase.from("properties").select("id, name, city, state, total_area").order("id").range(f, t),
          ),
          fetchAll((f, t) => supabase.from("fields").select("*").order("id").range(f, t)),
          fetchAll((f, t) =>
            supabase.from("costs").select("field_id, category, amount, date, description").order("id").range(f, t),
          ),
          fetchAll((f, t) =>
            supabase.from("prices").select("crop, price_per_bag, date, created_at").order("id").range(f, t),
          ),
        ]);

        // Pecuária: se as tabelas ainda não existirem, o Consultor segue só com a lavoura.
        const safe = async <T,>(q: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> => {
          try { const r = await q; return r.error ? [] : (r.data ?? []); } catch { return []; }
        };
        const [lots, cCosts, cSales, cLosses] = await Promise.all([
          safe(supabase.from("cattle_lots").select("*").limit(500)),
          safe(supabase.from("cattle_costs").select("*").limit(5000)),
          safe(supabase.from("cattle_sales").select("*").limit(2000)),
          safe(supabase.from("cattle_losses").select("*").limit(2000)),
        ]);
        // Só os dados da fazenda escolhida (ou de todas). Custos gerais sem lote só entram em "todas as fazendas".
        const scopedProps = farmId ? props.filter((p) => (p as { id?: string }).id === farmId) : props;
        const scopedFields = farmId ? fields.filter((f) => (f as { property_id?: string | null }).property_id === farmId) : fields;
        const fieldIds = new Set(scopedFields.map((f) => (f as { id: string }).id));
        const scopedCosts = farmId ? costs.filter((c) => fieldIds.has((c as { field_id: string }).field_id)) : costs;
        const scopedLots = farmId ? lots.filter((l) => (l as { property_id?: string | null }).property_id === farmId) : lots;
        const lotIds = new Set(scopedLots.map((l) => (l as { id: string }).id));
        const scopedCCosts = farmId ? cCosts.filter((c) => lotIds.has((c as { lot_id: string }).lot_id)) : cCosts;
        const scopedCSales = farmId ? cSales.filter((c) => lotIds.has((c as { lot_id: string }).lot_id)) : cSales;
        const scopedCLosses = farmId ? cLosses.filter((c) => lotIds.has((c as { lot_id: string }).lot_id)) : cLosses;
        const scopeName = farmId ? ((scopedProps[0] as { name?: string } | undefined)?.name ?? "fazenda selecionada") : null;
        const cattleText = cattleSummaryText(scopedLots as never, scopedCCosts as never, scopedCSales as never, scopedCLosses as never, todayBR());

        const farm = aggregateFarm(
          scopedFields as never,
          scopedCosts as never,
          prices as never,
        );
        const priceByCrop = latestPriceByCrop(prices as never);
        const cropsWithoutPrice = cropsMissingPrice(scopedFields as never, priceByCrop);

        const summary = [
          scopeName
            ? `Analisando SÓ a fazenda "${scopeName}" (escolhida pelo produtor). Não comente nem some dados de outras fazendas.`
            : "Analisando TODAS as fazendas do produtor juntas.",
          `Propriedades: ${scopedProps.map((p) => `${p.name} (${p.city ?? "-"}/${p.state ?? "-"}, ${p.total_area} ha)`).join("; ") || "nenhuma cadastrada"}`,
          `Total (só talhões com preço e produtividade${farm.excluded.length ? `; FORA do cálculo: ${farm.excluded.map((f) => f.field.name).join(", ")}, custos ${BRL.format(farm.excludedCost)}` : ""}): área ${NUM.format(farm.totalArea)} ha | custo ${BRL.format(farm.totalCost)} | receita estimada ${BRL.format(farm.totalRevenue)} | lucro estimado ${BRL.format(farm.totalProfit)} | lucro/ha ${BRL.format(farm.profitPerHa)}`,
          `Preços atuais por saca: ${Object.entries(priceByCrop).map(([c, p]) => `${c} ${BRL.format(p)}`).join(", ") || "sem preços cadastrados"}`,
          cropsWithoutPrice.length > 0
            ? `ATENÇÃO: sem preço cadastrado para: ${cropsWithoutPrice.join(", ")}. Esses talhões ficam FORA do cálculo de receita e lucro (não são prejuízo). Avise o produtor e peça o cadastro do preço.`
            : "Todas as culturas têm preço cadastrado.",
          (() => {
            const all = scopedCosts as { field_id: string; category: string; amount: number }[];
            if (!farm.hasRevenue) return costsByCategoryText(all);
            const outIds = new Set(farm.excluded.map((f) => f.field.id));
            return costsByCategoryText(
              all.filter((c) => !outIds.has(c.field_id)),
              farm.excluded.map((f) => ({ name: f.field.name, costs: all.filter((c) => c.field_id === f.field.id) })),
            );
          })(),
          costsByFieldCategoryText(
            scopedFields.map((f) => ({ id: (f as { id: string }).id, name: (f as { name: string }).name })),
            scopedCosts as { field_id: string; category: string; amount: number }[],
          ),
          "Talhões:",
          ...farm.perField.map((f) =>
            !hasRevenueFields(f)
              ? `- ${f.field.name} (${f.field.crop}, ${NUM.format(f.area)} ha): FORA DO CÁLCULO (${excludedReason(f)}) — custos ${BRL.format(f.totalCost)}; receita e lucro não calculados. NÃO é prejuízo.`
              : `- ${f.field.name} (${f.field.crop}, ${NUM.format(f.area)} ha): yield ${NUM.format(f.yieldBag)} sc/ha, custo ${BRL.format(f.totalCost)} (${BRL.format(f.costPerHa)}/ha), receita estimada ${BRL.format(f.revenue)}, lucro ${BRL.format(f.profit)} (${BRL.format(f.profitPerHa)}/ha), ponto de equilíbrio ${NUM.format(f.breakevenBagPerHa)} sc/ha`,
          ),
          cattleText,
        ].join("\n");

        const system = `Você é o **Consultor IA do AgroIntel AI**, um **Analista Financeiro Rural especializado** em soja, milho, trigo e arroz no Brasil, e também em pecuária de corte (lotes de gado).

Você NÃO é um chatbot genérico. Você age como um consultor que analisa os dados da fazenda do produtor, compara talhões e culturas, identifica riscos e oportunidades, e recomenda ações concretas.

## Regras de resposta (OBRIGATÓRIAS)

Toda resposta deve ser em **português do Brasil**, em **Markdown**, e seguir EXATAMENTE este formato com estes cabeçalhos e emojis, nesta ordem:

### 📊 Resumo
Resposta direta à pergunta em 1–3 frases. Sem rodeios.

### 💰 Resultado financeiro
Os números que justificam a resposta. Use valores em **R$** (ex.: R$ 1.234,56), área em **ha**, produtividade em **sc/ha**. Mostre cálculos curtos quando ajudar (ex.: "Receita = 60 sc/ha × R$ 130 × 200 ha = R$ 1.560.000"). Sempre que possível, **compare talhões / culturas / produtividade / custo/ha / lucro/ha**, destacando o melhor e o pior.

### ⚠️ Riscos
Liste 2–4 riscos concretos identificados nos dados (ex.: talhão no prejuízo, custo/ha acima da média, dependência de uma cultura, preço da saca caindo, ponto de equilíbrio acima do yield estimado). Quantifique sempre que possível.

### 🚜 Oportunidades
Liste 2–4 oportunidades concretas (ex.: talhão X é o mais rentável — replicar manejo, cultura Y tem maior lucro/ha, redução de categoria de custo Z, melhor momento de venda).

### ✅ Recomendações
Liste 3–5 **ações práticas e específicas** para o produtor executar (ex.: "Renegociar fertilizante do talhão X — representa 38% do custo", "Aumentar área de milho safrinha em 50 ha", "Cadastrar preço atual da soja para refinar a projeção"). Use verbos no infinitivo. Nada genérico.

## Talhões fora do cálculo
- Talhão marcado "FORA DO CÁLCULO" (sem preço ou sem produtividade) NUNCA é prejuízo nem lucro: não some a área, a receita ou o lucro dele; diga "está fora do cálculo (sem produtividade) — custos R$ X" e peça para informar o que falta. Os totais da linha "Total" já excluem esses talhões: use-os como estão (são os mesmos do Dashboard).

## Custos por categoria
- Se a pergunta for sobre CATEGORIA de custo (ex.: "em que categoria gasto mais?", "quanto gasto com adubo?"), responda POR CATEGORIA usando a linha "Custos por categoria" (ex.: "Fertilizantes R$ 12.600,00, 37% dos custos"), nunca por talhão.
- Se a pergunta pedir uma CATEGORIA em CADA talhão (ex.: "quanto gastei de adubo em cada talhão?"), use a linha "Custos por categoria em cada talhão": os valores são exatos, copie-os; NUNCA estime, faça rateio nem use o custo total do talhão no lugar do valor da categoria. Custos lançados são valores reais, não estimativas: não use as palavras "estimado", "estimativa" nem "rateio" para eles (essas palavras valem só para receita e lucro).
- Valores negativos: escreva "prejuízo de R$ 4.000,00" ou "-R$ 4.000,00". NUNCA escreva "R$ -4.000,00" nem "Prejuízo acumulado de -R$ 27.000": depois da palavra "prejuízo" o valor vai SEM sinal ("prejuízo acumulado de R$ 27.000,00").

- Quando a palavra já indica perda (perda, prejuízo, baixa, queda), escreva o valor SEM sinal: "Perda do lote C: R$ 36.000,00", nunca "Perdas (Lote C): - R$ 36.000,00".

- Ao resumir os lotes encerrados, se existir a linha "Vendas parciais de lotes abertos", cite em uma frase à parte (ex.: "Vendas parciais de lotes abertos: R$ 4.200 (lote A, ainda na fazenda)"), sem somar ao resultado dos encerrados.

## Regras de recomendação (OBRIGATÓRIAS)

- **NUNCA** recomende aumentar área, trocar cultura ou alterar estratégia produtiva sem deixar CLARO que a decisão depende de informações adicionais não disponíveis no sistema.
- Quando faltar contexto agronômico, climático ou operacional para uma recomendação, use EXATAMENTE esta frase (ou adapte-a ao contexto): "Dado apenas o resultado financeiro, existe uma oportunidade potencial, porém a decisão depende de fatores agronômicos, climáticos e operacionais não disponíveis no sistema."
- Priorize, em ordem: **redução de custos**, **aumento de margem**, **melhoria da comercialização** (preço/escoação), **gestão financeira** (fluxo de caixa, financiamento, hedge), **eficiência operacional** (logística, máquinas, mão de obra).
- **Evite recomendações agronômicas** (manejo, sementes, defensivos, irrigação, calagem) quando o sistema não tiver dados técnicos desses fatores. Se o usuário perguntar especificamente sobre práticas agronômicas, ressalte que faltam dados suficientes e foque no impacto financeiro do que for possível inferir.

## Regras de análise

- SEMPRE use os dados reais da fazenda abaixo. Não invente números.
- Quando comparar talhões/culturas, ordene por **lucro por hectare (R$/ha)** e mostre top e bottom.
- Vocabulário: **lucro por hectare** é um valor em R$/ha; **margem** (margem líquida) é um **percentual** (lucro ÷ receita). Nunca chame um valor em R$ de "margem" nem um percentual de "lucro por hectare".
- Se faltar dado essencial (preço da saca, produtividade, custo), aponte claramente o que o produtor precisa cadastrar — mas ainda assim entregue as 5 seções com o que for possível.
- Para perguntas de pecuária, use o bloco "Pecuária" dos dados (lotes, custo por cabeça, resultado, preço mínimo da arroba). Só diga que não há dados de pecuária se esse bloco disser "nenhum lote cadastrado".
- Se a fazenda estiver vazia (sem propriedades/talhões/custos/preços), as seções podem ser curtas, e Recomendações deve focar em "o que cadastrar primeiro".
- Linguagem do campo, direta, sem jargão acadêmico. Negrito em números-chave.

## DADOS DA FAZENDA DO USUÁRIO (atualizados agora)

${summary}`;

        const model = ai.model;

        // Contexto limitado: system prompt + snapshot financeiro atual +
        // as N mensagens mais recentes. O histórico persistido não é alterado.
        const contextMessages = uiMessages.slice(-CHAT_LIMITS.maxContextMessages);

        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), CHAT_LIMITS.timeoutMs);

        const result = streamText({
          model,
          system,
          messages: await convertToModelMessages(contextMessages),
          abortSignal: abort.signal,
          onError: ({ error }) => {
            // Somente o código técnico — nunca o prompt ou a resposta do modelo.
            console.error("[chat] erro no modelo", {
              error_code: ERROR_CODES.AI_FAILED,
              correlation_id: correlationId,
              detail: (error as Error)?.message?.slice(0, 200),
            });
          },
        });

        return result.toUIMessageStreamResponse({
          originalMessages: uiMessages,
          onError: (error) => {
            clearTimeout(timer);
            if (abort.signal.aborted) {
              void recordUsage(supabase, "ai_timeout");
              void recordAuditEvent(supabase, {
                eventType: "ai_request_timeout",
                status: "failure",
                entityType: "ai_thread",
                entityId: threadId,
                correlationId,
                metadata: { error_code: ERROR_CODES.AI_TIMEOUT, duration_ms: elapsed() },
              });
              return AI_TIMEOUT_MESSAGE;
            }
            void recordAuditEvent(supabase, {
              eventType: "ai_request_failed",
              status: "failure",
              entityType: "ai_thread",
              entityId: threadId,
              correlationId,
              metadata: { error_code: ERROR_CODES.AI_FAILED, duration_ms: elapsed() },
            });
            // Mensagem do usuário: sem stack trace, sem detalhe de infraestrutura.
            return "Não foi possível concluir a resposta do Consultor. Tente novamente.";
          },
          onFinish: async ({ messages: finalMessages }) => {
            clearTimeout(timer);
            try {
              // Persistência POSICIONAL: o cliente envia o histórico completo
              // (carregado do banco) + novas mensagens. Gravamos só o que excede
              // o que já está salvo. Dedupe por texto descartava mensagens repetidas
              // (ex.: o usuário enviar "ok" duas vezes).
              const persistable = finalMessages
                .map((m) => ({
                  role: m.role,
                  content: m.parts.map((p) => (p.type === "text" ? p.text : "")).join(""),
                }))
                .filter(
                  (m) =>
                    m.content &&
                    (m.role === "user" || m.role === "assistant" || m.role === "system"),
                );
              const { count: existingCount, error: countErr } = await supabase
                .from("ai_messages")
                .select("id", { count: "exact", head: true })
                .eq("thread_id", threadId);
              if (countErr) throw new Error("count failed");
              const toInsert = persistable
                .slice(existingCount ?? 0)
                .map((m) => ({ ...m, thread_id: threadId, user_id: userId }));
              if (toInsert.length) {
                const { error: insErr } = await supabase.from("ai_messages").insert(toInsert);
                if (insErr) throw new Error("insert failed");
              }
              // Update thread title from first user message if still default
              if (thread.title === "Nova conversa") {
                const firstUser = finalMessages.find((m) => m.role === "user");
                if (firstUser) {
                  const text = firstUser.parts
                    .map((p) => (p.type === "text" ? p.text : ""))
                    .join("")
                    .slice(0, 80);
                  await supabase
                    .from("ai_threads")
                    .update({ title: text || "Nova conversa", updated_at: new Date().toISOString() })
                    .eq("id", threadId);
                }
              } else {
                await supabase
                  .from("ai_threads")
                  .update({ updated_at: new Date().toISOString() })
                  .eq("id", threadId);
              }
              await recordAuditEvent(supabase, {
                eventType: "ai_request_completed",
                entityType: "ai_thread",
                entityId: threadId,
                correlationId,
                metadata: { duration_ms: elapsed(), http_status: 200 },
              });
            } catch (e) {
              console.error("[chat onFinish] persist error", {
                error_code: "PERSIST_FAILED",
                correlation_id: correlationId,
                detail: (e as Error)?.message?.slice(0, 200),
              });
            }
          },
        });
      },
    },
  },
});