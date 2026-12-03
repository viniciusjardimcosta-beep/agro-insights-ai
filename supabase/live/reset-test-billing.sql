-- Rode UMA vez, logo antes de trocar os segredos da Stripe para produção.
-- NÃO é migração: fica fora de supabase/migrations de propósito.
-- Apaga o rastro de cobrança do ambiente de TESTE (clientes/assinaturas de teste não existem na produção).

-- 1) CONFERÊNCIA: quem será afetado.
select s.user_id, u.email, s.status, s.plan_code, s.provider_customer_id, s.provider_subscription_id
from public.subscriptions s join auth.users u on u.id = s.user_id
where s.provider_customer_id is not null or s.provider_subscription_id is not null;

-- 2) RESET (rode depois de conferir a lista acima).
begin;
update public.subscriptions
set plan_code = 'trial',
    status = 'expired',
    provider = null, provider_customer_id = null, provider_subscription_id = null,
    current_period_started_at = null, current_period_ends_at = null,
    cancel_at_period_end = false, canceled_at = null
where provider_customer_id is not null or provider_subscription_id is not null;

-- checkouts de teste que ainda estejam abertos
update public.billing_checkouts set status = 'expired' where status = 'pending';

-- indicações feitas durante os testes (créditos de teste não existem na produção)
delete from public.referrals;

-- Plano Fundador consumido em teste volta a ficar disponível
update public.billing_eligibility set founder_eligible = true, consumed_at = null where consumed_at is not null;
commit;
