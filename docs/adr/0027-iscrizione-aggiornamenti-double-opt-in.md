# ADR-0027 — Iscrizione alle e-mail di aggiornamento: double opt-in senza JavaScript

**Stato:** accettata · 2026-12-15

**Contesto.** Il workflow di release invia il changelog come broadcast Resend al segment iscritti
(`RESEND_SEGMENT_ID`) e la privacy policy prevede le e-mail di aggiornamento con consenso, ma nessun
punto del prodotto aggiungeva contatti: il segment era vuoto e l'invio di 0.3.0 è stato saltato.
La landing non ha cookie né analytics, fa solo richieste first-party (`connect-src 'self'`) e deve
funzionare anche senza JavaScript.

**Decisione.**
- **Double opt-in.** Il form invia solo un'e-mail di conferma. L'indirizzo entra nel segment Resend
  solo dopo che il titolare apre il link **e** preme «Conferma» su `/updates`. Un semplice GET non
  conferma: gli scanner di posta (es. Safe Links) aprono i link, non premono pulsanti. È la prova del
  consenso (art. 7.1 GDPR) e impedisce di iscrivere indirizzi altrui.
- **Form HTML semplice → Edge Function `updates`.** POST `application/x-www-form-urlencoded`, risposta
  sempre 303 verso `/{lingua}/updates#esito` (`check-email`, `confirmed`, `expired`, `invalid`,
  `busy`, `error`), mostrato con CSS `:target`: nessun JavaScript, nessuna richiesta in background.
  Unica modifica alla CSP: `form-action` aggiunge l'origin del progetto Supabase. `connect-src` resta
  `'self'`, e un gate di qualità ammette solo singoli origin https.
- **Token di conferma cifrato**, AES-256-GCM su `{ email, locale, exp }` (48 ore), con chiave HKDF
  derivata dalla service-role key, iniettata nella funzione con etichetta di scopo. Nessun nuovo
  segreto. L'indirizzo non compare mai in un URL. Lo script di `/updates` sposta il token nel form e
  lo toglie dalla barra degli indirizzi.
- **Limiti senza IP.** Campo honeypot, controllo `Origin`, al massimo 1 e-mail ogni 10 minuti e 3
  in 24 ore per indirizzo, 60 all'ora in totale. Sono applicati in modo atomico da
  `claim_update_confirmation` (advisory lock). Le risposte non rivelano mai se un indirizzo è noto.
- **Dati.** Migrazione `20261215000000_update_subscriptions.sql`. Nessun indirizzo salvato: le righe
  sono indicizzate da un HMAC dell'indirizzo normalizzato, con una chiave casuale generata nel
  database (`update_hash_key`). Si conservano le date di invio e di conferma (prova del consenso).
  Le richieste mai confermate sono cancellate dopo 30 giorni e il log degli invii dopo un giorno
  (pg_cron). RLS attiva senza policy; le funzioni sono eseguibili solo da `service_role`.
- **Logica in `packages/shared/src/updates`** (contratto, token, handler puro, adapter Resend con
  `fetch` iniettato, e-mail in 5 lingue), testata con Vitest. La funzione Deno collega solo env, RPC e
  Resend. Configurazione da `cd-backend.yml`: `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_SEGMENT_ID`,
  `UPDATES_SITE_URL` = `PUBLIC_SITE_URL`.

**Privacy.** La privacy policy, nelle 5 lingue, descrive il double opt-in, il registro pseudonimo e
la sua conservazione. Supabase è elencato anche per le iscrizioni. La landing resta senza cookie né
analytics: l'invio del form è un'azione dell'utente verso un nostro responsabile del trattamento
(regione UE), non una richiesta a terzi al caricamento della pagina. Testi legali da far rivedere
al legale (`docs/legal-review.md`).

**Conseguenze.** Il segment si popola solo con iscritti confermati; il job del changelog
(`only=email`) invia appena c'è almeno un contatto raggiungibile. Ruotare la service-role key
invalida solo i link pendenti. Ruotare `update_hash_key` scollegherebbe le prove di consenso: non va
fatto.
