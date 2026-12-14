# ADR-0017 — Account gratuito facoltativo: OTP via e-mail e sync owner-only

**Stato:** accettata · 2026-12-14 · dietro flag `ENABLE_ACCOUNT_SYNC` (spento)

**Contesto.** ADR-0013 promette una sync cloud con account gratuito e facoltativo. TapLens resta
local-first: IndexedDB è la fonte di verità e tutto funziona senza account. Servono un accesso
senza password e senza permessi extra nell'estensione (niente `identity`, nessuna scheda o redirect),
dati leggibili solo dal proprietario, cancellazione self-service (art. 17 GDPR) e una privacy policy
che descriva l'account solo quando esiste davvero.

**Decisione.**
- **Accesso:** Supabase Auth, OTP a 6 cifre via e-mail (`signInWithOtp` + `verifyOtp`), codice
  digitato nel popup. Le e-mail contengono solo `{{ .Token }}`, mai link (template
  `infra/templates/sign-in-code.html`, 5 lingue in un solo messaggio). Scadenza 10 minuti, un invio
  al minuto per indirizzo.
- **SMTP:** Resend (stesso `RESEND_API_KEY` e mittente `RESEND_FROM` delle e-mail di aggiornamento),
  configurato da OpenTofu con `supabase_settings` sul progetto esistente (`SUPABASE_PROJECT_REF`).
  Precondizioni con soli nomi di variabili; test con provider simulati in `infra/tests/`
  (`tofu test` in CI). Apply solo manuale, con digest del piano revisionato (ADR-0012).
- **Dati:** migrazione `20261214000000_account_sync.sql`. Tabelle `synced_matches`,
  `synced_decks`, `synced_guides` con PK `(user_id, id)` (un id generato dal client non può
  collidere con, o bloccare, la riga di un altro utente), `payload` oggetto JSON che contiene il
  proprio `id` (64 KB; 256 KB per i mazzi), `deleted` come tombstone, `updated_at` impostato dal
  server (trigger, `clock_timestamp()`). Pull a keyset `(updated_at, id)` su indice
  `(user_id, updated_at, id)`.
- **Accesso ai dati:** RLS owner-only su ogni tabella; `anon` senza alcun privilegio;
  `authenticated` con UPDATE solo sulle colonne `id, payload, deleted` (proprietario e timestamp non
  modificabili dal client). La dashboard admin vede solo conteggi (ADR-0007).
- **Cancellazione:** `delete_my_account()` (security definer, solo `authenticated`) elimina
  l'utente da `auth.users`; il cascade rimuove ogni riga sincronizzata. I dati locali restano.
- **Un solo flag:** la GitHub Variable `ENABLE_ACCOUNT_SYNC` accende insieme OpenTofu
  (`TF_VAR_enable_account_sync`), la sezione 10 della privacy policy nelle 5 lingue
  (`PUBLIC_ACCOUNT_SYNC`, `apps/web/src/lib/legal.ts`) e la UI dell'estensione
  (`WXT_ACCOUNT_SYNC`). Spenta, nessuna di queste parti è visibile o attiva.

**Verifica.** Migrazioni applicate in ordine su `supabase/postgres` 17 e testate come ruoli
`authenticated`/`anon`: isolamento tra utenti, privilegi di colonna, controlli sul payload,
tombstone, upsert stile PostgREST, cascade della cancellazione, uso dell'indice.

**Accensione (ordine).** 1) Dominio Resend verificato (DKIM/SPF via `EMAIL_DNS_RECORDS_JSON`).
2) `ENABLE_ACCOUNT_SYNC=true`, poi workflow Infra: piano revisionato → apply manuale con
`plan_digest`. 3) Prova reale di accesso e di `delete_my_account()` sul progetto. 4) Revisione
legale della sezione 10 (`docs/legal-review.md`), aggiornando la data in `apps/web/src/lib/legal.ts`.
5) Deploy della landing e release dell'estensione con il flag attivo.

**Conseguenze.** Resend diventa responsabile del trattamento anche per l'indirizzo e-mail
dell'account. Con il flag acceso l'estensione arriva a 258,3/260 KB: margine minimo, da
risolvere prima dell'accensione (vedi Client).

**Client (estensione).**
- Flag a build: `WXT_ACCOUNT_SYNC` (da `vars.ENABLE_ACCOUNT_SYNC`) è una costante di build
  (`ACCOUNT_SYNC` in `lib/env.ts`): con il flag spento il bundle non contiene codice, testi né
  messaggi dell'account (252,5 KB JS totali); acceso, 258,3/260 KB. Prima di accenderlo va deciso se
  alzare il budget totale o alleggerire altro.
- Login: e-mail → codice di 6 cifre digitato nel popup (`/auth/v1/otp`, poi `/auth/v1/verify` type
  `email`); nessun redirect, nessun permesso sulle schede. Niente `supabase-js`: `fetch` verso GoTrue e
  PostgREST (`lib/account/supabase-api.ts`), risposte validate con Zod, errori tipizzati, mai log di
  corpi, token o indirizzi.
- Sessione: token in `chrome.storage.local` (`account.session.v1`), mai in `storage.sync`; refresh 60 s
  prima della scadenza; refresh rifiutato (4xx) ⇒ uscita locale, offline ⇒ si riprova.
- Sync (`lib/account/account-service.ts`, nel background): IndexedDB resta la fonte di verità. Ogni
  scrittura locale (partite, mazzi, guide, import di backup, eliminazioni) segna l'id come da inviare;
  la sync invia le modifiche (tutto, la prima volta) come `{id, payload, deleted}` e poi legge le righe
  cambiate dopo il cursore `(updated_at, id)`. Una modifica locale non ancora inviata non viene mai
  sovrascritta; le eliminazioni viaggiano come tombstone; le righe che questa versione non sa leggere
  vengono saltate. Sync 3 s dopo una modifica e con "Sincronizza ora".
- Uscita / cancellazione: "Esci" revoca la sessione e lascia i dati sul dispositivo; "Elimina account"
  (seconda conferma esplicita) chiama `delete_my_account()` e lascia i dati locali.
- Firefox: con il flag acceso il manifest dichiara opzionali anche `personallyIdentifyingInfo` e
  `websiteContent`, richiesti nel clic su "Invia il codice"; senza consenso nessuna chiamata di rete
  (fail closed).
- Limiti noti: conflitti risolti per riga (ultima scrittura inviata vince, salvo modifiche locali in
  attesa); una guida ricevuta sostituisce quella locale con lo stesso mazzo × archetipo.
