# ADR-0012 — Gate manuale dell'apply OpenTofu legato al plan revisionato

**Stato:** accettata · 2026-12-12

**Contesto.** L'apply era protetto dai required reviewers dell'environment `infrastructure`. Su un
repository privato con piano GitHub Team quella regola non è disponibile (API 422, serve Enterprise):
l'apply partiva da solo subito dopo il plan, a ogni push su `main` che tocca `infra/`.

**Decisione.** Push, PR e dispatch semplice eseguono solo il plan; il job summary mostra le modifiche
e il loro digest (SHA-256 di `resource_changes` + `output_changes` da `tofu show -json`, senza
timestamp né stato precedente). L'apply parte solo da `workflow_dispatch` su `main` con `apply=true`
e `plan_digest` uguale al digest del plan rivisto: il job confronta il digest del plan appena
calcolato e, se config o stato sono cambiati nel frattempo, si ferma senza applicare. `ci-guard`
verifica condizione, input e controllo. L'environment `infrastructure` resta limitato a `main`.

**Conseguenze.** L'apply è un gesto umano esplicito e applica esattamente ciò che è stato rivisto.
Un merge su `main` non cambia più l'infrastruttura da solo: dopo il merge serve il dispatch. Se il
piano passa a Enterprise si possono aggiungere i reviewer senza togliere il controllo del digest.
