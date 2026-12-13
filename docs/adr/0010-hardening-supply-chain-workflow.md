# ADR-0010 — Hardening di supply chain e workflow

**Stato:** accettata · 2026-12-09

**Contesto.** Il primo run della CI su `main` ha mostrato 16 finding bloccanti di Semgrep
(`p/github-actions`, regole supply chain di pnpm/npm/Dependabot) e un job di lint/typecheck/test che
non partiva finché le Variables di produzione non erano configurate.

**Decisione.**

- **Dipendenze:** `minimumReleaseAge` 7 giorni (pnpm, `.npmrc` per npm, cooldown Dependabot su tutti
  gli ecosistemi), `blockExoticSubdeps: true` (transitive solo dal registry), `trustPolicy:
  no-downgrade` (rifiuta versioni con provenance più debole delle precedenti).
- **Tool di CI pinnati:** action a SHA (già in vigore), immagini Docker per digest `@sha256`, CLI
  a versione fissa, mai `latest`: Supabase CLI da `supabase/setup-cli`; `wrangler` come devDependency
  esatta di `@taplens/web` (lockfile con hash di integrità e cooldown, nessuna action di terze parti
  vede il token Cloudflare).
- **Secrets al minimo privilegio:** solo nell'`env` dello step che li usa, mai a livello di workflow o
  di job (le action di terze parti dello stesso job non li vedono).
- **Niente script injection:** nessuna espressione `${{ }}` dentro `run:` (eccetto `matrix.*`): i valori
  arrivano allo script solo tramite `env`.
- **Deploy da `workflow_run`:** prima del checkout si verifica via API che il commit sia raggiungibile
  da `main`; altrimenti il deploy si rifiuta.
- **CI ermetica:** lint, typecheck e unit test non dipendono dalla configurazione di produzione (danno
  esito anche su PR di Dependabot e fork); build, E2E e deploy restano dietro il gate fail-fast.
- Le regole su secrets, injection, digest e `latest` sono **policy-as-code** in `tools/ci-guard`
  (`pnpm test`), oltre a Semgrep in CI.

**Conseguenze.** Una nuova versione di una dipendenza è installabile solo dopo 7 giorni; le correzioni
di sicurezza urgenti si applicano con un override esplicito e motivato nella PR. Gli aggiornamenti di
immagini e CLI pinnate sono manuali e deliberati.
