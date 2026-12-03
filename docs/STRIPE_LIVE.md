# Passagem da Stripe para produção (modo live)

O código aceita `STRIPE_ENVIRONMENT=live`, mas só com chave `sk_live_`/`rk_live_`. Toda resposta e todo evento da Stripe precisam ser do mesmo ambiente configurado; o que vier do outro é recusado. Dados de teste (clientes `cus_` de teste) NÃO existem na produção: por isso há um SQL de reset (`supabase/live/reset-test-billing.sql`).

## Ordem
1. **Ativar a conta Stripe** (Dashboard → "Ativar pagamentos"): dados da empresa/CPF, conta bancária, nome na fatura. Sem isso o modo live não cobra.
2. **Produtos e preços em modo live** (Dashboard sem o "Modo de teste"): 3 preços recorrentes em BRL, SEM período de teste: Pro mensal R$ 99,90; Pro anual R$ 999,00; Pro Fundador mensal R$ 69,90. Copiar os 3 `price_…`.
3. **Webhook em modo live**: endpoint `https://agrointelai.com.br/api/public/billing/stripe`, eventos `checkout.session.completed`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copiar o `whsec_…` desse endpoint (é diferente do de teste).
4. **Chave**: preferir chave restrita (`rk_live_…`) com permissão de escrita em Customers, Checkout Sessions, Subscriptions, Customer portal e leitura em Prices, Setup Intents e Invoices. Ou `sk_live_…`.
5. **Portal do cliente**: o app cria a configuração sozinho na primeira vez. Se a Stripe pedir, preencher em Configurações → Billing → Portal do cliente: nome do negócio, URL de Termos (`/termos`) e Privacidade (`/privacidade`).
6. **Segredos no Lovable Cloud** (trocar os de teste): `STRIPE_ENVIRONMENT=live`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_PRO_FOUNDER_MONTHLY`. `BILLING_PROVIDER` continua `stripe`.
7. **Rodar `supabase/live/reset-test-billing.sql`** no SQL Editor (primeiro o SELECT de conferência, depois o reset).
8. **Publicar** (Publish → Update).
9. **Teste real**: assinar o plano mensal com um cartão real (o seu), ver a assinatura `active` em Configurações → Assinatura, confirmar no Dashboard live, e então cancelar e pedir reembolso no Dashboard.

## Voltar para teste
Trocar os 6 segredos de volta para os de teste e publicar. Assinaturas feitas na produção ficam "ignoradas" pelo ambiente de teste (e vice-versa), nunca misturam.

## Fora do escopo
Nota fiscal (NFS-e), impostos e Pix não fazem parte desta etapa.
