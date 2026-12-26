import type { Dictionary } from './types';

export const it: Dictionary = {
  meta: {
    title: 'TapLens — Tracker gratuito delle partite di Magic, compatibile con endstep.cc',
    description:
      'Tracker gratuito delle partite di Magic: The Gathering per Chrome, Edge e Brave, compatibile con endstep.cc. Overlay in gioco con probabilità di pescata, carte e archetipo dell’avversario e la tua memoria di sideboard.',
    ogAlt: 'Overlay di TapLens con archetipo avversario e probabilità di pescata',
  },
  /** Same copy once the Firefox add-on is live on AMO (lib/availability.ts › FIREFOX_ADDON). */
  firefox: {
    description:
      'Tracker gratuito delle partite di Magic: The Gathering per Chrome, Edge, Brave e Firefox, compatibile con endstep.cc. Overlay in gioco con probabilità di pescata, carte e archetipo dell’avversario e la tua memoria di sideboard.',
    trust: 'Chrome · Edge · Brave · Firefox',
    installFrom: 'Installa da',
    chromeStore: 'Chrome Web Store',
    firefoxStore: 'Componenti aggiuntivi per Firefox',
    faqBrowsers:
      'Su Chrome, Microsoft Edge, Brave e sugli altri browser basati su Chromium che supportano le estensioni Manifest V3, e su Firefox dalla versione 142. Safari non è ancora supportato.',
  },
  skipLink: 'Vai al contenuto',
  nav: {
    label: 'Principale',
    features: 'Funzioni',
    pricing: 'Prezzi',
    faq: 'FAQ',
    about: 'Chi siamo',
    cta: 'Aggiungi al browser',
  },
  hero: {
    eyebrow: 'Estensione browser · Gratis',
    compat: 'Compatibile con',
    title: ['Gioca la partita.', 'Al resto pensa TapLens.'],
    lede: 'Un tracker delle partite di Magic: The Gathering nel tuo browser: probabilità di pescata, carte e archetipo probabile dell’avversario, e come hai sidato l’ultima volta in questo matchup — in un overlay che si riduce a un’icona quando non ti serve. Gratis per tutti.',
    cta: 'Aggiungi al tuo browser — è gratis',
    secondary: 'Scopri le funzioni',
    trust: [
      'Nessun account richiesto',
      'Dati salvati sul tuo dispositivo',
      'Chrome · Edge · Brave · Firefox in arrivo',
    ],
    demoCaption:
      'Demo interattiva con dati di esempio (UW Control contro Mono-Red, game 2): trascina bordi o angoli dell’overlay per ridimensionarlo; rimpicciolito al minimo, con il suo pulsante o con Esc si riduce alla lente.',
  },
  features: {
    title: 'Tutto quello che serve. Niente di superfluo.',
    lede: 'Ogni funzione qui sotto è già nell’estensione, gratis per tutti.',
    soon: 'In arrivo',
    items: [
      {
        kicker: 'Automatico',
        title: 'Rilevamento match',
        body: 'Partite, game, mano o pesca: registrati senza premere un tasto.',
      },
      {
        kicker: 'In tempo reale',
        title: 'Overlay in-game',
        body: 'Probabilità di pescata del tuo mazzo, carte dell’avversario con copie e rivelazioni dalla mano, e archetipo probabile, confrontato con i mazzi del metagame (in Duel Commander, dal comandante). Collassabile a icona; prova il caldo tema Tabletop.',
      },
      {
        kicker: 'Tra i game',
        title: 'Memoria di sideboard',
        body: 'Impara come sidi davvero in ogni matchup (mazzo, formato, archetipo avversario) e te lo mostra tra i game, accanto alla tua guida e alle tue note.',
      },
      {
        kicker: 'Mazzi',
        title: 'Ogni mazzo a colpo d’occhio',
        body: 'Winrate, dettaglio per matchup e lista di ogni mazzo, su uno storico illimitato che resta sul tuo dispositivo. Incolla una lista per importarla, con nome e formato riconosciuti; condividi un mazzo come immagine.',
      },
      {
        kicker: 'Statistiche',
        title: 'Winrate che contano',
        body: 'Totale, per archetipo avversario e di mano contro di pesca. A fine match confermi l’archetipo con un tap, e puoi aggiungere una nota a ogni match.',
      },
      {
        kicker: 'Torneo',
        title: 'Export PDF',
        body: 'Due pagine pronte da stampare: la lista torneo, poi le guide di sideboard. Generato sul tuo dispositivo.',
      },
    ],
  },
  privacy: {
    title: 'Privacy by design, non per slogan.',
    body: 'Partite, mazzi, guide di sideboard e note vivono nel tuo browser. Le statistiche anonime sulle sidate restano spente finché non le attivi e contengono solo carte, archetipi ed esiti: mai nomi utente, mai indirizzi IP.',
    openSource:
      'Non serve crederci sulla parola: TapLens è open source con licenza Apache-2.0, quindi chiunque può verificare cosa fa con i tuoi dati.',
    openSourceLink: 'Leggi il codice sorgente',
    points: [
      'Zero cookie di profilazione',
      'Snapshot diagnostici senza dati personali',
      'Statistiche anonime solo se le attivi',
    ],
  },
  pricing: {
    title: 'Gratis. Tutto.',
    lede: 'Nessun piano a pagamento e nessun limite: ogni funzione, disponibile oggi o in arrivo, è gratuita per tutti.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'per sempre',
      note: 'Tutte le funzioni, senza limiti.',
      cta: 'Installa gratis',
      items: [
        'Rilevamento automatico dei match',
        'Overlay con carte avversarie, archetipo e probabilità',
        'Storico illimitato sul dispositivo',
        'Winrate totale, per mazzo, mano/pesca',
        'Export PDF lista e guida di sideboard',
        'Memoria di sideboard per matchup, mostrata tra i game',
        'Account gratuito facoltativo con sincronizzazione cloud',
        'Segnalazione bug con diagnostica anonima',
      ],
    },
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
        q: 'Che cos’è TapLens?',
        a: 'Un’estensione gratuita per il browser che registra le tue partite di Magic: The Gathering sul client web endstep.cc. Rileva da sola match e game, mostra in un overlay in gioco le probabilità di pescata e le carte e l’archetipo probabile dell’avversario, ricorda come sidi in ogni matchup e conserva winrate, mazzi e note sul tuo dispositivo.',
      },
      {
        q: 'TapLens è gratuito?',
        a: 'Sì, del tutto: non esiste un piano a pagamento. Ogni funzione, disponibile oggi o indicata come “In arrivo”, è gratuita per tutti.',
      },
      {
        q: 'Su quali browser funziona?',
        a: 'Su Chrome, Microsoft Edge, Brave e sugli altri browser basati su Chromium che supportano le estensioni Manifest V3. Firefox è in arrivo; Safari non è ancora supportato.',
      },
      {
        q: 'Con quale client di gioco è compatibile?',
        a: 'TapLens è compatibile con il client web endstep.cc. È un progetto indipendente, non affiliato né approvato da Endstep o da Wizards of the Coast.',
      },
      {
        q: 'Dove vengono salvati i miei dati?',
        a: 'Nel tuo browser (IndexedDB), sul tuo dispositivo: partite, mazzi, guide di sideboard e note. Anche il PDF viene generato lì. È in arrivo un account gratuito e facoltativo per sincronizzare i dispositivi: resterà disattivato finché non lo attivi tu.',
      },
      {
        q: 'Che dati raccoglie TapLens?',
        a: 'Nulla, a meno che non lo scelga tu. Se attivi le statistiche anonime sulle sidate nell’estensione, invia solo le carte entrate e uscite, archetipi, formato, numero del game, mano/pesca, esito e settimana: niente nomi utente, niente indirizzi IP, nessun identificativo. Puoi disattivarle in qualsiasi momento.',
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
    source: 'Codice sorgente (Apache-2.0)',
    support: 'Supporto',
    vat: 'P.IVA',
    rea: 'REA',
    capital: 'Capitale sociale',
    disclaimer:
      'TapLens è un progetto indipendente, non affiliato, sponsorizzato o approvato da Endstep o da Wizards of the Coast. Magic: The Gathering è un marchio di Wizards of the Coast LLC.',
    madeBy: 'Un prodotto',
  },
  updates: {
    title: 'Novità sulle versioni',
    hint: 'Un’email quando esce una nuova versione. Nient’altro, e ti cancelli con un clic.',
    label: 'Indirizzo email',
    placeholder: 'tu@esempio.it',
    submit: 'Avvisami',
    consent: 'Prima ti mandiamo un’email di conferma: non succede nulla finché non confermi.',
    privacyLink: 'Come trattiamo il tuo indirizzo',
    honeypot: 'Lascia vuoto questo campo',
    page: {
      title: 'Novità sulle versioni · TapLens',
      description: 'Ricevi un’email quando esce una nuova versione di TapLens.',
      heading: 'Ricevi le novità sulle versioni',
      intro: 'Un’email quando esce una nuova versione di TapLens, con cosa è cambiato. Nient’altro.',
      back: 'Torna a TapLens',
      checkEmail: {
        title: 'Controlla la posta',
        body: 'Se l’indirizzo è valido, ti stiamo inviando un’email di conferma. Apri il link che contiene entro 48 ore per confermare.',
      },
      confirmed: {
        title: 'Iscrizione confermata',
        body: 'Riceverai un’email quando esce una nuova versione di TapLens. Ogni email contiene il link per cancellarti.',
      },
      expired: {
        title: 'Questo link non funziona più',
        body: 'I link di conferma valgono 48 ore. Chiedine uno nuovo qui sotto.',
      },
      invalid: {
        title: 'Controlla l’indirizzo',
        body: 'Non sembra un indirizzo email valido. Riprova qui sotto.',
      },
      busy: {
        title: 'Troppe richieste in questo momento',
        body: 'Limitiamo le email di conferma per proteggere la casella di tutti. Riprova tra un’ora.',
      },
      error: {
        title: 'Qualcosa è andato storto',
        body: 'La richiesta non è andata a buon fine. Riprova tra qualche minuto.',
      },
      confirm: {
        title: 'Conferma l’iscrizione',
        body: 'Premi il pulsante per ricevere un’email a ogni nuova versione di TapLens.',
        button: 'Conferma l’iscrizione',
        noscript: 'Per confermare serve JavaScript: attivalo per questa pagina e riapri il link dell’email.',
      },
    },
  },
  support: {
    title: 'Supporto · TapLens',
    description: 'Aiuto con TapLens: segnala un bug dall’estensione o scrivici.',
    heading: 'Supporto',
    intro: 'Qualcosa non funziona, o hai un’idea da proporre? Ecco il modo più rapido per contattarci.',
    reportHeading: 'Segnala un bug dall’estensione',
    reportSteps: [
      'Apri il popup di TapLens e scegli “Segnala un bug”.',
      'Controlla lo snapshot diagnostico: non contiene dati personali e nulla viene inviato finché non premi “Invia segnalazione”.',
      'Dopo l’invio vedi un riferimento: conservalo se vuoi ricontattarci.',
    ],
    emailHeading: 'Scrivici',
    emailBody:
      'Se l’invio dall’estensione non riesce, o preferisci l’e-mail: nella finestra della segnalazione scegli “Copia e apri la pagina di supporto”, poi incolla lo snapshot copiato in un’e-mail per noi, con cosa è successo e il tuo riferimento se ce l’hai. Idee e suggerimenti sono benvenuti allo stesso indirizzo.',
    emailButton: 'Scrivi un’e-mail',
    emailSubject: 'Supporto TapLens',
    privacy: 'Usiamo il tuo indirizzo e il tuo messaggio solo per risponderti.',
    privacyLink: 'Informativa privacy',
    back: 'Torna a TapLens',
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
            'L’estensione TapLens salva storico delle partite, mazzi (liste), guide di sideboard e note, i cambi di sideboard che ricorda per ogni matchup, statistiche e preferenze solo nel tuo browser (IndexedDB e `chrome.storage`), compresi il mazzo e i cambi di sideboard che legge dal client di gioco durante le tue partite. Questi dati non vengono mai inviati ai nostri server. L’export PDF (lista e guide di sideboard) viene generato sul tuo dispositivo.',
          ],
          items: [],
        },
        {
          heading: '3. Dati trattati, finalità e basi giuridiche',
          paragraphs: [],
          items: [
            '**Statistiche anonime sulle sidate** (disattivate di default: inviate solo se le attivi nell’estensione): carte entrate e uscite dal sideboard, archetipi (il tuo e quello dell’avversario), formato, numero del game, mano o pesca, esito e settimana ISO. Non contengono nome utente, indirizzo IP né identificativi di dispositivo o di sessione e servono solo a calcolare i suggerimenti aggregati della community; non conserviamo l’indirizzo IP insieme a esse (vedi “Log tecnici delle richieste al server” più sotto). Base giuridica: il tuo consenso (art. 6, par. 1, lett. a GDPR e art. 122 del Codice privacy, che recepisce l’art. 5, par. 3 della direttiva ePrivacy), revocabile in qualsiasi momento con lo stesso interruttore, senza pregiudicare gli invii precedenti. In Firefox vengono inviate solo se concedi anche l’autorizzazione del browser alla raccolta dati.',
            '**Segnalazione bug** (solo su tua iniziativa): versione dell’estensione, tipo e versione del browser, eventi diagnostici ripuliti da email, URL con parametri, IP e token, e la descrizione che scrivi. Puoi rivedere lo snapshot prima dell’invio. Base giuridica: tua richiesta di assistenza (art. 6.1.b GDPR). Dopo l’invio vedi un riferimento casuale che identifica la segnalazione, non te. Se invece ci scrivi per e-mail (per esempio dalla pagina di supporto), usiamo il tuo indirizzo e il tuo messaggio solo per risponderti.',
            '**Log tecnici delle richieste al server**: le richieste al nostro backend (statistiche anonime, segnalazioni di bug, iscrizioni agli aggiornamenti) sono gestite dalle Edge Functions di Supabase. Come ogni server web, Supabase registra automaticamente log tecnici di ogni richiesta, che includono l’indirizzo IP e lo user agent, che consultiamo solo per sicurezza, prevenzione degli abusi e diagnosi dei malfunzionamenti; sono cancellati automaticamente entro 7 giorni. Non copiamo mai l’indirizzo IP nel nostro database e non lo colleghiamo mai a ciò che invii. Base giuridica: art. 6.1.f GDPR, legittimo interesse alla sicurezza e al funzionamento del servizio.',
            '**Email di aggiornamento**: indirizzo email, solo previo tuo consenso, espresso confermando il link dell’email che ti inviamo dopo l’iscrizione (double opt-in) e revocabile in ogni momento tramite il link presente in ogni email (art. 6.1.a). Come prova del consenso e per limitare gli abusi conserviamo un registro pseudonimo: un hash con chiave dell’indirizzo (mai l’indirizzo stesso) con le date delle email di conferma e della tua conferma.',
            '**Sito web**: il sito è statico, non usa cookie di profilazione né strumenti di analisi. Il fornitore di hosting può trattare log tecnici di sicurezza (indirizzo IP, user agent) per il tempo strettamente necessario (art. 6.1.f, legittimo interesse alla sicurezza del servizio).',
            '**Aggiornamento del catalogo degli archetipi**: al massimo una volta al giorno e mai durante un match, l’estensione scarica dal nostro sito il catalogo pubblico degli archetipi, per riconoscere mazzi e formati senza connessione. La richiesta non contiene dati personali, cookie, identificativi né dati di gioco; come per ogni visita al sito, il fornitore di hosting può trattare l’indirizzo IP nei log tecnici di sicurezza per il tempo strettamente necessario (art. 6.1.f GDPR, legittimo interesse a mantenere aggiornata la funzione e sicuro il servizio).',
            '**Metagame di endstep.cc e i tuoi mazzi**: al massimo una volta all’ora e solo per i formati cambiati, l’estensione legge direttamente da endstep.cc le statistiche pubbliche del suo metagame (archetipi e carte più giocate), senza cookie né dati che ti riguardano, per riconoscere gli archetipi avversari con gli stessi nomi che vedi lì. Su endstep.cc legge anche la lista completa dei tuoi mazzi salvati nuovi o modificati, con la sessione con cui hai già effettuato l’accesso; nulla viene inviato a noi e le liste restano sul tuo dispositivo. endstep.cc è un terzo indipendente: come per ogni richiesta, riceve il tuo indirizzo IP, secondo la propria informativa (art. 6.1.f GDPR, legittimo interesse alle funzioni che usi).',
            '**I tuoi avversari, le tue partite su endstep.cc e il tuo rating, solo sul tuo dispositivo**: per mostrarti il bilancio contro un avversario, non registrare mai due volte la stessa partita e disegnare il tuo rating nel tempo, l’estensione conserva nel tuo browser: gli identificativi che endstep.cc assegna alle tue partite; un’impronta con chiave (hash) del nome utente dell’avversario al posto del nome, calcolata con una chiave casuale creata sul tuo dispositivo che non lo lascia mai, quindi senza significato altrove; e, per le partite classificate, il tuo rating, la tua posizione e lo stato provvisorio all’inizio della partita, letti su endstep.cc con la sessione con cui sei già collegato. Solo quando lo chiedi, importa le tue partite passate dallo storico di endstep.cc (data, formato, classificata o no, punteggio, esito, mazzo e avversario, quest’ultimo conservato solo come quell’impronta). I nomi utente servono solo per un istante a calcolare l’impronta e non vengono mai salvati. Niente di tutto questo viene inviato a noi, sincronizzato con un account o incluso nelle statistiche anonime o nelle segnalazioni di bug, e le impronte sono escluse dai backup. Base giuridica: art. 6(1)(f) GDPR, legittimo interesse alle funzioni che usi; puoi cancellare questi dati in qualsiasi momento eliminando le partite o disinstallando l’estensione.',
          ],
        },
        {
          heading: '4. Responsabili del trattamento e trasferimenti',
          paragraphs: [
            'Ci avvaliamo di fornitori nominati responsabili del trattamento ai sensi dell’art. 28 GDPR: Cloudflare (hosting del sito), Supabase (statistiche anonime, segnalazioni di bug e iscrizioni agli aggiornamenti, regione UE), Resend (invio e-mail). Eventuali trasferimenti fuori dall’UE si basano sull’EU-US Data Privacy Framework o sulle Clausole Contrattuali Standard.',
          ],
          items: [],
        },
        {
          heading: '5. Conservazione',
          paragraphs: [
            'I dati locali restano sul tuo dispositivo finché non disinstalli l’estensione o non li elimini dalle impostazioni. Le statistiche anonime sulle sidate sono cancellate automaticamente 12 mesi dopo la settimana a cui si riferiscono. L’indirizzo e-mail per gli aggiornamenti è conservato finché non annulli l’iscrizione o non ci chiedi di cancellarlo; il registro di una richiesta mai confermata è cancellato dopo 30 giorni. Le segnalazioni di bug sono cancellate entro 12 mesi dalla chiusura. I log tecnici delle richieste al server di Supabase sono cancellati entro 7 giorni. I backup cifrati del nostro database sono conservati su Cloudflare R2, in Europa (regione Europa orientale), e cancellati dopo 30 giorni: i dati cancellati dal database scompaiono così anche dai backup entro 30 giorni. Le e-mail di assistenza sono conservate solo per il tempo necessario a gestire la richiesta.',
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
          paragraphs: [
            'Le e-mail di aggiornamento sono riservate a chi ha raggiunto l’età del consenso digitale nel proprio Paese (art. 8 GDPR; 14 anni in Italia). L’estensione non richiede alcun account e non chiede la tua età.',
          ],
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
    /** Optional account + sync (ADR-0017): published only with PUBLIC_ACCOUNT_SYNC (lib/legal.ts). */
    privacyAccount: {
      localFirstNote:
        'Eccezione, solo se lo scegli tu: con l’account gratuito facoltativo, i dati che sincronizzi (partite, mazzi e guide di sideboard con le loro note) vengono conservati anche sui nostri server, così puoi usarli sugli altri tuoi dispositivi (sezione 10).',
      section: {
        heading: '10. Account gratuito facoltativo e sincronizzazione',
        paragraphs: [
          'L’account è facoltativo e gratuito: TapLens funziona completamente anche senza. Se ne crei uno dal popup dell’estensione, trattiamo:',
        ],
        items: [
          '**Indirizzo e-mail**, per inviarti un codice di accesso a 6 cifre e identificare il tuo account. Non viene mai usato per marketing né mostrato ad altri utenti o nella nostra dashboard di amministrazione. Base giuridica: esecuzione del servizio che hai richiesto (art. 6, par. 1, lett. b GDPR).',
          '**Dati sincronizzati**: le partite (carte avversarie viste, archetipi, risultati, date e le tue note), i mazzi e le guide di sideboard tenuti allineati tra i tuoi dispositivi. Ogni record può essere letto e modificato solo dal tuo account (sicurezza a livello di riga); noi vediamo solo conteggi aggregati. Base giuridica: art. 6, par. 1, lett. b GDPR. Gli identificativi delle partite di endstep.cc, le impronte degli avversari e il tuo rating non vengono mai sincronizzati.',
          '**Dati di sicurezza del servizio di accesso**: data di creazione dell’account e dell’ultimo accesso, e l’indirizzo IP delle richieste di accesso nei log di sicurezza a breve conservazione, per prevenire abusi (art. 6, par. 1, lett. f, legittimo interesse alla sicurezza del servizio).',
          '**Responsabili del trattamento**: Supabase (database e autenticazione, regione UE) e Resend (invio dei codici di accesso). Eventuali trasferimenti fuori dall’UE si basano sull’EU-US Data Privacy Framework o sulle Clausole Contrattuali Standard.',
          '**Conservazione e cancellazione**: account e dati sincronizzati restano finché non elimini l’account. Puoi eliminarlo in qualsiasi momento dal popup dell’estensione: l’account e tutti i record sincronizzati vengono cancellati subito, mentre i dati sui tuoi dispositivi restano dove sono.',
          '**Età**: l’account è riservato a chi ha raggiunto l’età del consenso digitale nel proprio Paese (14 anni in Italia).',
        ],
      },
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
            'L’estensione salva le tue preferenze (ad esempio lo stato dell’overlay, la lingua o la tua scelta sulle statistiche anonime) in `chrome.storage` sul tuo dispositivo. Non si tratta di cookie e queste informazioni non vengono condivise.',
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
