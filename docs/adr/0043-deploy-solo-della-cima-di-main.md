# ADR-0043 — I deploy pubblicano solo la cima di `main`

**Stato:** accettata · 2026-12-17 (implementata: `.github/workflows/{cd-web.yml,cd-backend.yml}`,
`tools/ci-guard/src/policy.test.ts`)

**Contesto.**
- I CD (landing e backend) partono a ogni CI verde di un push su `main` (`workflow_run`) e
  controllavano solo che il commit fosse *raggiungibile* da `main`.
- Le CI però finiscono fuori ordine: l'E2E aspetta l'unico runner pesante condiviso (ADR-0006). Il
  2026-12-16 la CI di `3a9633b` è finita alle 20:48, 58 minuti dopo quella del suo figlio `ad6e9ae`
  (19:50). Il suo deploy ha pubblicato `3a9633b` sopra `ad6e9ae`: la landing è tornata indietro di un
  commit (fix dell'hero perso) e il backend è stato ridistribuito dallo stesso commit più vecchio.
- La `concurrency` a livello di workflow non basta: serializza i run ma tiene un solo run in attesa,
  e un run vecchio arrivato dopo prende il posto di quello nuovo in attesa.

**Decisione.**
1. Un job `target` (senza segreti, GitHub-hosted, fuori dalla coda di deploy) confronta il commit
   con `main`: `identical` → deploy; `ahead` (commit di `main` ormai superato) → nessun deploy, run
   verde con un avviso, perché la CI del commit più nuovo farà il suo deploy; qualsiasi altro stato
   (fuori da `main`) → errore, come prima.
2. Il job `deploy` dipende da `target` (`needs`) e parte solo con `deploy == 'true'`; la
   `concurrency` (`cd-web-production`, `cd-backend-production`) passa dal workflow al job `deploy`,
   così un run superato non entra mai nella coda.
3. `workflow_dispatch` resta il modo per ripubblicare a mano: su `main` il commit è la cima.
4. `tools/ci-guard` verifica la struttura (job `target`, `needs`, coda solo sul deploy, stesso commit
   nel checkout) ed esegue lo script del passo contro un'API finta per i quattro stati.

**Conseguenze.**
- Se la cima di `main` è rossa, i commit precedenti verdi non vengono più pubblicati: produzione
  resta all'ultimo deploy finché la cima non torna verde (o si ripubblica a mano dalla cima).
- Il controllo vale al momento del job `target`: un commit più nuovo, arrivato dopo, si mette in coda
  dietro al deploy in corso e lo sostituisce appena finisce.
- Un job in più per run (pochi secondi su GitHub-hosted).
