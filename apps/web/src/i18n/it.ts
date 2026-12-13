import type { Dictionary } from './types';

export const it: Dictionary = {
  meta: {
    title: 'TapLens — Tracker gratuito delle partite di Magic, compatibile con endstep.cc',
    description:
      'Estensione gratuita per Chrome, Edge e Brave: traccia in automatico le tue partite di Magic: The Gathering, mostra le carte avversarie, stima l’archetipo e calcola le probabilità di pescata in tempo reale.',
    ogAlt: 'Overlay di TapLens con archetipo avversario e probabilità di pescata',
  },
  skipLink: 'Vai al contenuto',
  nav: {
    label: 'Principale',
    features: 'Funzioni',
    pricing: 'Prezzi',
    faq: 'FAQ',
    about: 'Chi siamo',
    cta: 'Aggiungi a Chrome',
  },
  hero: {
    eyebrow: 'Estensione browser · Gratis',
    compat: 'Compatibile con',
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
  about: {
    title: 'Chi siamo',
    body: [
      'TapLens è progettato, sviluppato e mantenuto da {company}.',
      'È un progetto indipendente, non affiliato a Endstep né a Wizards of the Coast. Assistenza, segnalazioni di bug e richieste privacy sono gestite direttamente dal nostro team, senza intermediari.',
    ],
    company: 'Visita il sito di {company}',
    contact: 'Scrivici',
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
  langSwitch: { label: 'Lingua' },
  notFound: {
    meta: 'Pagina non trovata.',
    title: 'Fuori fuoco.',
    body: 'La pagina che cerchi non esiste.',
    home: 'Torna alla home',
  },
  legal: {
    updated: 'Ultimo aggiornamento',
    reviewNote:
      'Bozza in attesa di revisione legale. Le traduzioni sono fornite per comodità: in caso di discrepanze prevale la versione italiana.',
    privacy: {
      title: 'Privacy Policy',
      description: 'Come TapLens tratta i dati personali, ai sensi del Regolamento (UE) 2016/679 (GDPR).',
      sections: [
        {
          heading: '1. Titolare del trattamento',
          paragraphs: [
            '**{company}**, {address}, P.IVA {vatId}. Contatto privacy: [{privacyEmail}](mailto:{privacyEmail}).',
          ],
          items: [],
        },
        {
          heading: '2. Principio generale: i tuoi dati restano sul tuo dispositivo',
          paragraphs: [
            'L’estensione TapLens salva lo storico delle partite, i mazzi e le statistiche esclusivamente nel tuo browser (IndexedDB e `chrome.storage`). Questi dati non vengono inviati ai nostri server, salvo che tu attivi la sincronizzazione cloud del piano Pro.',
          ],
          items: [],
        },
        {
          heading: '3. Dati trattati, finalità e basi giuridiche',
          paragraphs: [],
          items: [
            '**Statistiche anonime sulle sidate** (attive di default, disattivabili in qualsiasi momento): carte inserite/rimosse, archetipi, numero del game, mano/pesca, esito e settimana ISO. Non contengono nome utente, indirizzo IP, identificativi di dispositivo o di sessione. Sono dati anonimi e servono a calcolare i suggerimenti aggregati della community. L’indirizzo IP necessario al trasporto della richiesta non viene registrato. L’invio si basa sul nostro legittimo interesse a migliorare i suggerimenti (art. 6, par. 1, lett. f GDPR): puoi opporti in qualsiasi momento con l’interruttore di opt-out, che blocca subito ogni invio. In Firefox vengono inviate solo se concedi anche l’autorizzazione alla raccolta dati.',
            '**Segnalazione bug** (solo su tua iniziativa): versione dell’estensione, tipo e versione del browser, eventi diagnostici ripuliti da email, URL con parametri, IP e token, e la descrizione che scrivi. Puoi rivedere lo snapshot prima dell’invio. Base giuridica: tua richiesta di assistenza (art. 6.1.b GDPR).',
            '**Account Pro e pagamenti**: indirizzo email e stato dell’abbonamento; i dati di pagamento sono trattati direttamente da Stripe e non transitano dai nostri sistemi. Base giuridica: esecuzione del contratto (art. 6.1.b) e obblighi fiscali (art. 6.1.c).',
            '**Email di aggiornamento**: indirizzo email, solo previo tuo consenso, revocabile in ogni momento tramite il link presente in ogni email (art. 6.1.a).',
            '**Sito web**: il sito è statico, non usa cookie di profilazione né strumenti di analisi. Il fornitore di hosting può trattare log tecnici di sicurezza (indirizzo IP, user agent) per il tempo strettamente necessario (art. 6.1.f, legittimo interesse alla sicurezza del servizio).',
          ],
        },
        {
          heading: '4. Responsabili del trattamento e trasferimenti',
          paragraphs: [
            'Ci avvaliamo di fornitori nominati responsabili ex art. 28 GDPR: Cloudflare (hosting del sito), Supabase (autenticazione, sincronizzazione Pro e segnalazioni bug, region UE), Stripe (pagamenti), Resend (invio email). Eventuali trasferimenti extra-UE avvengono sulla base del Data Privacy Framework UE-USA o di Clausole Contrattuali Standard.',
          ],
          items: [],
        },
        {
          heading: '5. Conservazione',
          paragraphs: [
            'I dati locali restano sul tuo dispositivo finché non disinstalli l’estensione o li cancelli dalle impostazioni. I dati dell’account Pro sono conservati per la durata dell’abbonamento e poi per i tempi imposti dalla legge. Le segnalazioni bug sono cancellate entro 12 mesi dalla chiusura.',
          ],
          items: [],
        },
        {
          heading: '6. I tuoi diritti',
          paragraphs: [
            'Puoi esercitare i diritti di accesso, rettifica, cancellazione, limitazione, portabilità e opposizione (artt. 15–22 GDPR) scrivendo a [{privacyEmail}](mailto:{privacyEmail}). Hai inoltre diritto di proporre reclamo al Garante per la protezione dei dati personali ([garanteprivacy.it](https://www.garanteprivacy.it)) o all’autorità di controllo del tuo Paese.',
          ],
          items: [],
        },
        {
          heading: '7. Minori',
          paragraphs: ['Il servizio Pro non è destinato a minori di 14 anni.'],
          items: [],
        },
        {
          heading: '8. Decisioni automatizzate e natura facoltativa dei dati',
          paragraphs: [
            'TapLens non adotta decisioni basate unicamente su trattamenti automatizzati, compresa la profilazione (art. 22 GDPR). Il conferimento dei dati è facoltativo: l’estensione funziona completamente senza inviarci nulla.',
          ],
          items: [],
        },
        {
          heading: '9. Modifiche a questa informativa',
          paragraphs: [
            'Pubblichiamo ogni modifica su questa pagina aggiornando la data in alto. Se una modifica riguarda il trattamento di dati già raccolti, ti chiederemo il consenso nei casi previsti dalla legge.',
          ],
          items: [],
        },
      ],
    },
    cookie: {
      title: 'Cookie Policy',
      description: 'Informativa sull’uso di cookie e tecnologie simili su TapLens.',
      sections: [
        {
          heading: 'Nessun cookie, nessun banner',
          paragraphs: [
            'Questo sito non installa cookie di profilazione, di analisi o di terze parti e non utilizza strumenti di tracciamento. Per questo non ti chiediamo alcun consenso: non c’è nulla da accettare.',
          ],
          items: [],
        },
        {
          heading: 'Preferenza di lingua',
          paragraphs: [
            'Se scegli una lingua con il selettore, il sito la ricorda nella memoria locale del browser (`taplens.locale.v1`). Non è un cookie, non viene mai inviata a noi e serve solo alla funzione che hai richiesto; puoi eliminarla cancellando i dati del sito.',
          ],
          items: [],
        },
        {
          heading: 'Font e risorse',
          paragraphs: [
            'Tutte le risorse (inclusi i font) sono servite dal nostro dominio: nessuna richiesta viene inviata a servizi esterni come Google Fonts durante la navigazione.',
          ],
          items: [],
        },
        {
          heading: 'Estensione',
          paragraphs: [
            'L’estensione salva le tue preferenze (ad esempio lo stato dell’overlay, la lingua o l’opt-out dalle statistiche) in `chrome.storage` sul tuo dispositivo. Non si tratta di cookie e queste informazioni non vengono condivise.',
          ],
          items: [],
        },
        {
          heading: 'Contatti',
          paragraphs: ['Per domande scrivi a [{privacyEmail}](mailto:{privacyEmail}).'],
          items: [],
        },
      ],
    },
  },
};
