# ADR-0018 — `zod/mini` per gli schemi condivisi

**Stato:** accettata · 2026-12-14 (implementata: `packages/shared/src/schemas`, `env`, `domain`,
`i18n/schema.ts`, `zod.ts`; client account dell'estensione; dashboard admin; Edge Functions)

**Contesto.** Con `ENABLE_ACCOUNT_SYNC` attivo l'estensione arrivava a 259,7 / 260 KB gzip di JS
(budget `tools/quality`). Lo strato "classic" di Zod (metodi concatenati `.min().optional()`) stava
nel chunk condiviso da background, popup e dashboard; il content script usava già `zod/mini` (bridge).

**Decisione.** Tutti gli schemi di `packages/shared` e gli schemi propri di estensione e dashboard
passano a `zod/mini` (API funzionale, stesso core di Zod 4). Regole, forme degli errori e allow-list
devono restare **identiche**:
1. Equivalenze 1:1: `.min/.max` → `z.gte/z.lte` (numeri) o `z.minLength/z.maxLength`;
   `.int()` → `z.int()`; `.optional()/.nullable()/.default()/.catch()/.or()` → `z.optional`,
   `z.nullable`, `z._default`, `z.catch`, `z.union`; `.transform/.refine` → `z.pipe(…, z.transform)`
   e `.check(z.refine)`. Ogni metodo classic è implementato esattamente così nella libreria.
2. Messaggi: classic registra la lingua inglese alla prima costruzione di uno schema, mini no.
   `useEnglishErrors()` (`packages/shared/src/zod.ts`) la registra negli entry point (estensione e
   pagina admin tramite `configureZodForCsp()`, le tre Edge Functions) e in `parseEnv` /
   `translationIssues`, che trasformano gli issue in testo.
3. Prova: `zod-parity.test.ts` esegue ogni schema esportato su un campione valido e su ~11 400
   mutazioni generate (chiavi mancanti, tipi sbagliati, chiavi extra, limiti, array troppo lunghi) e
   confronta l'impronta SHA-256 di esito, dati e issue completi (codice, percorso, limiti, messaggio).
   Lo snapshot è stato registrato con Zod classic prima della migrazione ed è rimasto identico.

**Conseguenze.** Estensione con account attivo: 247,1 KB (Chrome) / 247,4 KB (Firefox), circa 12,6 KB
di margine. Codice nuovo usa `import * as z from 'zod/mini'`; `zod` classic resta solo negli
strumenti Node (`tools/release`), fuori dai bundle. Un cambio voluto di schema aggiorna lo snapshot
di parità nello stesso commit, con revisione.
