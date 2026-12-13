# Checklist revisione legale (prima del lancio)

I testi della Privacy e Cookie Policy vivono nei dizionari `apps/web/src/i18n/{en,it,de,es,fr}.ts`
(sezione `legal`) e sono **bozze tecniche** coerenti con l'implementazione: vanno validati da un
consulente prima della pubblicazione. Ogni pagina legale mostra la nota "bozza in attesa di revisione;
in caso di discrepanze prevale la versione italiana".

- [ ] Privacy policy: titolare, basi giuridiche, responsabili ex art. 28 (Cloudflare, Supabase,
      Resend), trasferimenti extra-UE, tempi di conservazione, diritti, minori.
- [ ] Valutazione dell'anonimato effettivo della telemetria (WP29 Opinion 05/2014);
      base giuridica: consenso (opt-in, ADR-0014), conservazione 12 mesi.
- [ ] Termini di servizio di un servizio interamente gratuito (nessun abbonamento, ADR-0013); account facoltativo.
- [ ] Informativa e consenso per le email di aggiornamento (double opt-in).
- [ ] Uso dei marchi: "compatibile con endstep.cc", disclaimer Wizards of the Coast (Fan Content Policy).
- [ ] Dati societari completi nel footer (ragione sociale, sede, P.IVA, REA, capitale sociale).
- [ ] Scheda Chrome Web Store: dichiarazioni sulla privacy coerenti con questa policy.
- [ ] Traduzioni EN/DE/ES/FR della Privacy e Cookie Policy: conformità terminologica (DSGVO, RGPD),
      clausola di prevalenza della versione italiana, riferimento all'autorità di controllo.
- [ ] Preferenza di lingua in `localStorage` (`taplens.locale.v1`): conferma che rientra tra gli
      strumenti strettamente necessari (art. 122 Codice privacy / art. 5.3 ePrivacy), senza banner.
- [ ] Firefox: dichiarazione `data_collection_permissions` (telemetria come `technicalAndInteraction`
      opzionale) coerente con la policy e con la scheda AMO.
