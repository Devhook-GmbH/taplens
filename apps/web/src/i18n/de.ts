import type { Dictionary } from './types';

export const de: Dictionary = {
  meta: {
    title: 'TapLens — Kostenloser Magic-Match-Tracker, kompatibel mit endstep.cc',
    description:
      'Kostenlose Erweiterung für Chrome, Edge und Brave: Trackt deine Matches in Magic: The Gathering automatisch, zeigt die Karten deines Gegners, schätzt seinen Archetyp und berechnet deine Ziehwahrscheinlichkeiten in Echtzeit.',
    ogAlt: 'TapLens-Overlay mit gegnerischem Archetyp und Ziehwahrscheinlichkeiten',
  },
  skipLink: 'Zum Inhalt springen',
  nav: {
    label: 'Hauptmenü',
    features: 'Funktionen',
    pricing: 'Preise',
    faq: 'FAQ',
    about: 'Über uns',
    cta: 'Zu Chrome hinzufügen',
  },
  hero: {
    eyebrow: 'Browser-Erweiterung · Kostenlos',
    compat: 'Kompatibel mit',
    title: ['Du spielst.', 'TapLens schreibt mit.'],
    lede: 'Jedes Match automatisch getrackt. Gegnerische Karten, wahrscheinlicher Archetyp und Ziehwahrscheinlichkeiten in einem Overlay, das sich zum Icon verkleinert, wenn du es nicht brauchst.',
    cta: 'Zu Chrome hinzufügen — kostenlos',
    secondary: 'Funktionen ansehen',
    trust: ['Kein Konto nötig', 'Daten bleiben auf deinem Gerät', 'Chrome · Edge · Brave'],
    demoCaption: 'Live-Demo: Klapp das Overlay ein und wechsle die Tabs.',
  },
  features: {
    title: 'Alles, was du brauchst. Nichts, was du nicht brauchst.',
    lede: 'Der kostenlose Plan bietet mehr, als andere Tracker gegen Bezahlung anbieten.',
    items: [
      {
        kicker: 'Automatisch',
        title: 'Match-Erkennung',
        body: 'Matches, Games, Play oder Draw: erfasst, ohne einen Knopf zu drücken.',
      },
      {
        kicker: 'Echtzeit',
        title: 'In-Game-Overlay',
        body: 'Gesehene Karten des Gegners, Archetyp-Schätzung und Ziehwahrscheinlichkeiten. Lässt sich zum Icon einklappen.',
      },
      {
        kicker: 'Ein Klick',
        title: 'Archetyp bestätigen',
        body: 'Bestätige nach dem Match in einer Sekunde den Archetyp deines Gegners — für Statistiken, denen du vertrauen kannst.',
      },
      {
        kicker: 'Unbegrenzt',
        title: 'Lokaler Verlauf',
        body: 'Jedes Match bleibt auf deinem Gerät — ohne Limits, ohne Cloud-Zwang.',
      },
      {
        kicker: 'Statistiken',
        title: 'Winrates, die zählen',
        body: 'Gesamt, pro Deck, pro gegnerischem Archetyp sowie auf dem Play vs. auf dem Draw.',
      },
      {
        kicker: 'Turnier',
        title: 'PDF-Export',
        body: 'Deckliste und Sideboard-Guide, fertig zum Ausdrucken.',
      },
    ],
  },
  privacy: {
    title: 'Datenschutz by Design, nicht als Slogan.',
    body: 'Deine Matches leben in deinem Browser. Anonyme Sideboard-Statistiken enthalten nur Karten, Archetypen und Ergebnisse — niemals Benutzernamen, niemals IP-Adressen. Du kannst sie jederzeit deaktivieren.',
    points: [
      'Keine Tracking-Cookies',
      'Diagnose-Snapshots ohne personenbezogene Daten',
      'Opt-out mit einem Klick',
    ],
  },
  pricing: {
    title: 'Großzügig von Anfang an.',
    lede: 'Der komplette Tracker ist kostenlos, für immer. Pro ergänzt das kollektive Wissen der Community.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'für immer',
      note: 'Der ganze Tracker, ohne Limits.',
      cta: 'Kostenlos installieren',
      items: [
        'Automatische Match-Erkennung',
        'Overlay mit gegnerischen Karten, Archetyp und Wahrscheinlichkeiten',
        'Unbegrenzter Verlauf auf dem Gerät',
        'Winrate gesamt, pro Deck, Play/Draw',
        'PDF-Deckliste und Sideboard-Guide',
        'Bug-Reports mit anonymer Diagnose',
      ],
    },
    pro: {
      name: 'Pro',
      price: '1,99 €',
      cadence: 'pro Monat',
      note: 'Für alle, die sich ernsthaft auf Turniere vorbereiten.',
      cta: 'Pro holen',
      items: [
        'Alles aus Free',
        'Erinnerung vor Game 2/3: wie du zuletzt gesidet hast',
        'Sideboard-Empfehlungen aus anonymen Community-Daten',
        'Cloud-Sync zwischen Geräten',
      ],
    },
    lifetime: 'Auch als Lifetime-Lizenz mit Einmalzahlung erhältlich.',
  },
  about: {
    title: 'Über uns',
    body: [
      'TapLens wird von {company} entworfen, entwickelt und gepflegt.',
      'Es ist ein unabhängiges Projekt, nicht verbunden mit Endstep oder Wizards of the Coast. Support, Fehlermeldungen und Datenschutzanfragen bearbeitet unser Team direkt, ohne Zwischenstellen.',
    ],
    company: 'Website von {company} besuchen',
    contact: 'Schreib uns',
  },
  faq: {
    title: 'Häufige Fragen',
    items: [
      {
        q: 'Ist TapLens kostenlos?',
        a: 'Ja. Der komplette Tracker — automatische Erkennung, Overlay, unbegrenzter Verlauf, Statistiken und PDF-Export — ist für immer kostenlos. Pro (1,99 € pro Monat oder Lifetime) ergänzt Sideboard-Empfehlungen der Community und Cloud-Sync.',
      },
      {
        q: 'Welche Browser werden unterstützt?',
        a: 'Chrome, Microsoft Edge, Brave und andere Chromium-basierte Browser, die Manifest-V3-Erweiterungen unterstützen.',
      },
      {
        q: 'Mit welchem Spiel-Client ist TapLens kompatibel?',
        a: 'TapLens ist kompatibel mit dem Web-Client endstep.cc. Es ist ein unabhängiges Projekt, das weder mit Endstep noch mit Wizards of the Coast verbunden ist oder von ihnen unterstützt wird.',
      },
      {
        q: 'Wo werden meine Daten gespeichert?',
        a: 'In deinem Browser (IndexedDB), auf deinem Gerät. Mit Pro kannst du den Cloud-Sync aktivieren, verschlüsselt bei der Übertragung.',
      },
      {
        q: 'Welche Daten erhebt TapLens?',
        a: 'Nur anonyme Sideboard-Statistiken: Karten, Archetypen, Game-Nummer, Play/Draw und Ergebnis. Keine Benutzernamen, keine IP-Adressen, keine Kennungen. Du kannst sie in den Einstellungen deaktivieren.',
      },
      {
        q: 'Wie melde ich ein Problem?',
        a: 'Über den Button „Bug melden“ in der Erweiterung: Er erstellt einen Diagnose-Snapshot ohne jegliche personenbezogene Daten, den du vor dem Senden prüfen kannst.',
      },
    ],
  },
  footer: {
    tagline: 'Der Magic-Tracker, der dir nicht im Weg steht.',
    legal: 'Rechtliches',
    privacy: 'Datenschutzerklärung',
    cookies: 'Cookie-Richtlinie',
    vat: 'USt-IdNr.',
    rea: 'REA',
    capital: 'Stammkapital',
    disclaimer:
      'TapLens ist ein unabhängiges Projekt und steht in keiner Verbindung zu Endstep oder Wizards of the Coast; es wird von diesen weder gesponsert noch unterstützt. Magic: The Gathering ist eine Marke von Wizards of the Coast LLC.',
    madeBy: 'Ein Produkt von',
  },
  langSwitch: { label: 'Sprache' },
  notFound: {
    meta: 'Seite nicht gefunden.',
    title: 'Unscharf.',
    body: 'Die gesuchte Seite existiert nicht.',
    home: 'Zurück zur Startseite',
  },
  legal: {
    updated: 'Zuletzt aktualisiert',
    reviewNote:
      'Entwurf, die rechtliche Prüfung steht noch aus. Übersetzungen dienen nur der Information: Bei Abweichungen ist die italienische Fassung maßgeblich.',
    privacy: {
      title: 'Datenschutzerklärung',
      description:
        'Wie TapLens personenbezogene Daten gemäß der Verordnung (EU) 2016/679 (Datenschutz-Grundverordnung, DSGVO) verarbeitet.',
      sections: [
        {
          heading: '1. Verantwortlicher',
          paragraphs: [
            '**{company}**, {address}, USt-IdNr. {vatId}. Kontakt für Datenschutzfragen: [{privacyEmail}](mailto:{privacyEmail}).',
          ],
          items: [],
        },
        {
          heading: '2. Grundprinzip: Deine Daten bleiben auf deinem Gerät',
          paragraphs: [
            'Die Erweiterung TapLens speichert Match-Verlauf, Decks und Statistiken ausschließlich in deinem Browser (IndexedDB und `chrome.storage`). Diese Daten werden nicht an unsere Server übermittelt, es sei denn, du aktivierst den Cloud-Sync im Pro-Plan.',
          ],
          items: [],
        },
        {
          heading: '3. Verarbeitete Daten, Zwecke und Rechtsgrundlagen',
          paragraphs: [],
          items: [
            '**Anonyme Sideboard-Statistiken** (standardmäßig aktiviert, jederzeit deaktivierbar): ein- und ausgesidete Karten, Archetypen, Game-Nummer, Play/Draw, Ergebnis und ISO-Kalenderwoche. Sie enthalten keinen Benutzernamen, keine IP-Adresse und keine Geräte- oder Sitzungskennung. Es handelt sich um anonyme Daten, die zur Berechnung der aggregierten Empfehlungen der Community dienen. Die für die Übertragung der Anfrage erforderliche IP-Adresse wird nicht gespeichert. Die Übermittlung beruht auf unserem berechtigten Interesse, die Empfehlungen zu verbessern (Art. 6 Abs. 1 lit. f DSGVO): Du kannst jederzeit mit dem Opt-out-Schalter widersprechen, der jede Übermittlung sofort stoppt. In Firefox werden sie nur gesendet, wenn du zusätzlich die Berechtigung zur Datenerhebung erteilst.',
            '**Bug-Reports** (nur auf deine Initiative): Version der Erweiterung, Browsertyp und -version, Diagnoseereignisse, aus denen E-Mail-Adressen, URLs mit Parametern, IP-Adressen und Tokens entfernt wurden, sowie die von dir verfasste Beschreibung. Du kannst den Snapshot vor dem Senden prüfen. Rechtsgrundlage: deine Supportanfrage (Art. 6 Abs. 1 lit. b DSGVO).',
            '**Pro-Konto und Zahlungen**: E-Mail-Adresse und Abonnementstatus; Zahlungsdaten werden direkt von Stripe verarbeitet und gelangen nie in unsere Systeme. Rechtsgrundlage: Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO) und steuerrechtliche Pflichten (Art. 6 Abs. 1 lit. c DSGVO).',
            '**Update-E-Mails**: E-Mail-Adresse, nur mit deiner Einwilligung, die du jederzeit über den Link in jeder E-Mail widerrufen kannst (Art. 6 Abs. 1 lit. a DSGVO).',
            '**Website**: Die Website ist statisch und verwendet weder Profiling-Cookies noch Analysetools. Der Hosting-Anbieter kann technische Sicherheitsprotokolle (IP-Adresse, User-Agent) für die unbedingt erforderliche Dauer verarbeiten (Art. 6 Abs. 1 lit. f DSGVO, berechtigtes Interesse an der Sicherheit des Dienstes).',
          ],
        },
        {
          heading: '4. Auftragsverarbeiter und Übermittlungen',
          paragraphs: [
            'Wir setzen Anbieter ein, die als Auftragsverarbeiter gemäß Art. 28 DSGVO beauftragt sind: Cloudflare (Hosting der Website), Supabase (Authentifizierung, Pro-Sync und Bug-Reports, Region EU), Stripe (Zahlungen), Resend (E-Mail-Versand). Etwaige Übermittlungen in Länder außerhalb der EU erfolgen auf Grundlage des EU-US Data Privacy Framework oder von Standardvertragsklauseln.',
          ],
          items: [],
        },
        {
          heading: '5. Speicherdauer',
          paragraphs: [
            'Lokale Daten bleiben auf deinem Gerät, bis du die Erweiterung deinstallierst oder sie in den Einstellungen löschst. Daten des Pro-Kontos werden für die Dauer des Abonnements und anschließend für die gesetzlich vorgeschriebenen Fristen aufbewahrt. Bug-Reports werden innerhalb von 12 Monaten nach ihrem Abschluss gelöscht.',
          ],
          items: [],
        },
        {
          heading: '6. Deine Rechte',
          paragraphs: [
            'Du kannst deine Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15–22 DSGVO) ausüben, indem du an [{privacyEmail}](mailto:{privacyEmail}) schreibst. Außerdem hast du das Recht, Beschwerde bei der italienischen Datenschutzaufsichtsbehörde (Garante per la protezione dei dati personali, [garanteprivacy.it](https://www.garanteprivacy.it)) oder bei der Aufsichtsbehörde deines Landes einzulegen.',
          ],
          items: [],
        },
        {
          heading: '7. Minderjährige',
          paragraphs: ['Der Pro-Dienst richtet sich nicht an Kinder unter 14 Jahren.'],
          items: [],
        },
        {
          heading: '8. Automatisierte Entscheidungen und Freiwilligkeit',
          paragraphs: [
            'TapLens trifft keine ausschließlich auf automatisierter Verarbeitung beruhenden Entscheidungen, einschließlich Profiling (Art. 22 DSGVO). Die Bereitstellung von Daten ist freiwillig: Die Erweiterung funktioniert vollständig, ohne uns etwas zu senden.',
          ],
          items: [],
        },
        {
          heading: '9. Änderungen dieser Erklärung',
          paragraphs: [
            'Wir veröffentlichen jede Änderung auf dieser Seite und aktualisieren das Datum oben. Betrifft eine Änderung die Verarbeitung bereits erhobener Daten, holen wir deine Einwilligung ein, soweit das Gesetz dies verlangt.',
          ],
          items: [],
        },
      ],
    },
    cookie: {
      title: 'Cookie-Richtlinie',
      description: 'Wie TapLens Cookies und ähnliche Technologien verwendet.',
      sections: [
        {
          heading: 'Keine Cookies, kein Banner',
          paragraphs: [
            'Diese Website setzt keine Profiling-, Analyse- oder Drittanbieter-Cookies und verwendet keine Tracking-Tools. Deshalb bitten wir dich um keine Einwilligung: Es gibt nichts zu akzeptieren.',
          ],
          items: [],
        },
        {
          heading: 'Spracheinstellung',
          paragraphs: [
            'Wenn du über die Auswahl eine Sprache wählst, merkt sich die Website diese im lokalen Speicher deines Browsers (`taplens.locale.v1`). Das ist kein Cookie, wird nie an uns übermittelt und dient ausschließlich der von dir gewünschten Funktion; du kannst den Eintrag löschen, indem du die Websitedaten löschst.',
          ],
          items: [],
        },
        {
          heading: 'Schriftarten und Ressourcen',
          paragraphs: [
            'Alle Ressourcen, einschließlich der Schriftarten, werden von unserer eigenen Domain ausgeliefert: Während du surfst, wird keine Anfrage an externe Dienste wie Google Fonts gesendet.',
          ],
          items: [],
        },
        {
          heading: 'Erweiterung',
          paragraphs: [
            'Die Erweiterung speichert deine Einstellungen (zum Beispiel den Zustand des Overlays, die Sprache oder das Opt-out für Statistiken) in `chrome.storage` auf deinem Gerät. Das sind keine Cookies, und sie werden nicht weitergegeben.',
          ],
          items: [],
        },
        {
          heading: 'Kontakt',
          paragraphs: ['Bei Fragen schreib an [{privacyEmail}](mailto:{privacyEmail}).'],
          items: [],
        },
      ],
    },
  },
};
