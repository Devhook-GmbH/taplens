import type { Dictionary } from './types';

export const it: Dictionary = {
  meta: {
    title: 'TapLens — Tracker automatico delle partite di Magic nel browser',
    description:
      'Estensione gratuita per Chrome, Edge e Brave: traccia in automatico le tue partite di Magic: The Gathering, mostra le carte avversarie, stima l’archetipo e calcola le probabilità di pescata in tempo reale.',
    ogAlt: 'Overlay di TapLens con archetipo avversario e probabilità di pescata',
  },
  nav: { features: 'Funzioni', pricing: 'Prezzi', faq: 'FAQ', cta: 'Aggiungi a Chrome' },
  hero: {
    eyebrow: 'Estensione browser · Gratis',
    title: ['Gioca la partita.', 'Al resto pensa TapLens.'],
    lede: 'Ogni match tracciato in automatico. Carte avversarie, archetipo probabile e probabilità di pescata in un overlay che si riduce a un’icona quando non ti serve.',
    cta: 'Aggiungi a Chrome — è gratis',
    secondary: 'Scopri le funzioni',
    trust: ['Nessun account richiesto', 'Dati salvati sul tuo dispositivo', 'Chrome · Edge · Brave'],
    demoCaption: 'Demo interattiva: prova a ridurre l’overlay e a cambiare scheda.',
  },
  features: {
    title: 'Tutto quello che serve. Niente di superfluo.',
    lede: 'Il piano gratuito include più di quanto offrono gli altri tracker a pagamento.',
    items: [
      {
        kicker: 'Automatico',
        title: 'Rilevamento match',
        body: 'Partite, game, mano o pesca: registrati senza premere un tasto.',
      },
      {
        kicker: 'In tempo reale',
        title: 'Overlay in-game',
        body: 'Carte avversarie viste, stima dell’archetipo e probabilità di pescata. Collassabile a icona.',
      },
      {
        kicker: 'Un tap',
        title: 'Conferma archetipo',
        body: 'A fine match confermi l’archetipo avversario in un secondo, per statistiche affidabili.',
      },
      {
        kicker: 'Illimitato',
        title: 'Storico locale',
        body: 'Ogni partita resta sul tuo dispositivo, senza limiti e senza cloud obbligatorio.',
      },
      {
        kicker: 'Statistiche',
        title: 'Winrate che contano',
        body: 'Totale, per mazzo, per archetipo avversario e di mano contro di pesca.',
      },
      {
        kicker: 'Torneo',
        title: 'Export PDF',
        body: 'Lista torneo e guida di sideboard pronte da stampare.',
      },
    ],
  },
  privacy: {
    title: 'Privacy by design, non per slogan.',
    body: 'Le tue partite vivono nel tuo browser. Le statistiche anonime sulle sidate contengono solo carte, archetipi ed esito: mai nomi utente, mai indirizzi IP. Puoi disattivarle quando vuoi.',
    points: [
      'Zero cookie di profilazione',
      'Snapshot diagnostici senza dati personali',
      'Opt-out in un clic',
    ],
  },
  pricing: {
    title: 'Generoso di default.',
    lede: 'Il tracker completo è gratis, per sempre. Pro aggiunge l’intelligenza della community.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'per sempre',
      note: 'Tutto il tracker, senza limiti.',
      cta: 'Installa gratis',
      items: [
        'Rilevamento automatico dei match',
        'Overlay con carte avversarie, archetipo e probabilità',
        'Storico illimitato sul dispositivo',
        'Winrate totale, per mazzo, mano/pesca',
        'Export PDF lista e guida di sideboard',
        'Segnalazione bug con diagnostica anonima',
      ],
    },
    pro: {
      name: 'Pro',
      price: '1,99 €',
      cadence: 'al mese',
      note: 'Per chi prepara i tornei sul serio.',
      cta: 'Passa a Pro',
      items: [
        'Tutto il piano Free',
        'Promemoria pre-Game 2/3: come hai sidato l’ultima volta',
        'Sidata consigliata dai dati anonimi della community',
        'Sincronizzazione cloud tra dispositivi',
      ],
    },
    lifetime: 'Disponibile anche come licenza Lifetime con pagamento unico.',
  },
  faq: {
    title: 'Domande frequenti',
    items: [
      {
        q: 'TapLens è gratuito?',
        a: 'Sì. Il tracker completo — rilevamento automatico, overlay, storico illimitato, statistiche ed export PDF — è gratis per sempre. Il piano Pro (1,99 €/mese o Lifetime) aggiunge sidate consigliate dalla community e sincronizzazione cloud.',
      },
      {
        q: 'Su quali browser funziona?',
        a: 'Su Chrome, Microsoft Edge, Brave e sugli altri browser basati su Chromium che supportano le estensioni Manifest V3.',
      },
      {
        q: 'Con quale client di gioco è compatibile?',
        a: 'TapLens è compatibile con il client web endstep.cc. È un progetto indipendente, non affiliato né approvato da Endstep o da Wizards of the Coast.',
      },
      {
        q: 'Dove vengono salvati i miei dati?',
        a: 'Nel tuo browser (IndexedDB), sul tuo dispositivo. Con il piano Pro puoi attivare la sincronizzazione cloud cifrata in transito.',
      },
      {
        q: 'Che dati raccoglie TapLens?',
        a: 'Solo statistiche anonime sulle sidate: carte, archetipi, numero del game, mano/pesca ed esito. Nessun nome utente, nessun indirizzo IP, nessun identificativo. Puoi disattivarle dalle impostazioni.',
      },
      {
        q: 'Come segnalo un problema?',
        a: 'Dal pulsante “Segnala bug” nell’estensione: genera uno snapshot diagnostico ripulito da qualsiasi dato personale, che puoi rivedere prima dell’invio.',
      },
    ],
  },
  footer: {
    tagline: 'Il tracker di Magic che resta fuori dai piedi.',
    legal: 'Note legali',
    privacy: 'Privacy Policy',
    cookies: 'Cookie Policy',
    vat: 'P.IVA',
    rea: 'REA',
    capital: 'Capitale sociale',
    disclaimer:
      'TapLens è un progetto indipendente, non affiliato, sponsorizzato o approvato da Endstep o da Wizards of the Coast. Magic: The Gathering è un marchio di Wizards of the Coast LLC.',
    madeBy: 'Un prodotto',
  },
  langSwitch: { label: 'English', target: 'en' },
};
