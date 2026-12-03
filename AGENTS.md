# AGENTS.md

- Billing goes through the provider adapter in `src/lib/billing/providers/*.server.ts` only; why: keeps gateway APIs and secrets out of the rest of the app.
- Webhooks never apply event payloads; they re-fetch the subscription from the gateway by persisted ID and reconcile via pure `reconcile.ts`; why: makes out-of-order and tampered events harmless.
- Billing is fail-closed: `STRIPE_ENVIRONMENT` (test|live), the key prefix and every gateway object's `livemode` must all match, otherwise nothing is charged or applied; why: no mixing of test and real money. Live was enabled on request (see `docs/STRIPE_LIVE.md`).
