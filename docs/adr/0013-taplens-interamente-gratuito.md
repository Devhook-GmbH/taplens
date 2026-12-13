# ADR-0013 — TapLens interamente gratuito

**Stato:** accettata · 2026-12-13

**Contesto.** Il progetto prevedeva un piano Pro (1,99 €/mese o Lifetime, Stripe) con promemoria
pre-Game 2/3, sidata consigliata dalla community e sync cloud. Nessuna parte del pagamento è mai
stata implementata (tabella `entitlements` vuota, nessun webhook).

**Decisione.** Nessun piano a pagamento: ogni funzione, presente e futura, è gratuita. Le ex funzioni
Pro entrano nel piano unico; la sync cloud arriverà con un **account gratuito e facoltativo**
(l'estensione resta pienamente utilizzabile senza account, local-first).

**Conseguenze.**
- Landing: prezzi, FAQ, JSON-LD e `llms*.txt` senza Pro; le funzioni non ancora rilasciate
  mostrano "In arrivo" (`apps/web/src/lib/availability.ts`), per non pubblicizzare ciò che
  l'estensione non fa (tutela del consumatore).
- Privacy policy: niente Stripe né dati di pagamento.
- Backend: migrazione `20261213000000_drop_paid_plans.sql` elimina `entitlements` e il tipo `plan`;
  `admin_overview()` e la dashboard non riportano più piani né conversione.
