import type { Dictionary } from './types';

export const de: Dictionary = {
  meta: {
    title: 'TapLens — Kostenloser Magic-Match-Tracker, kompatibel mit endstep.cc',
    description:
      'Kostenloser Match-Tracker für Magic: The Gathering für Chrome, Edge und Brave, kompatibel mit endstep.cc. In-Game-Overlay mit Ziehwahrscheinlichkeiten, den Karten und dem Archetyp des Gegners und deinem Sideboard-Gedächtnis.',
    ogAlt: 'TapLens-Overlay mit gegnerischem Archetyp und Ziehwahrscheinlichkeiten',
  },
  /** Same copy once the Firefox add-on is live on AMO (lib/availability.ts › FIREFOX_ADDON). */
  firefox: {
    description:
      'Kostenloser Match-Tracker für Magic: The Gathering für Chrome, Edge, Brave und Firefox, kompatibel mit endstep.cc. In-Game-Overlay mit Ziehwahrscheinlichkeiten, den Karten und dem Archetyp des Gegners und deinem Sideboard-Gedächtnis.',
    trust: 'Chrome · Edge · Brave · Firefox',
    installFrom: 'Installieren über',
    chromeStore: 'Chrome Web Store',
    firefoxStore: 'Add-ons für Firefox',
    faqBrowsers:
      'Chrome, Microsoft Edge, Brave und andere Chromium-basierte Browser, die Manifest-V3-Erweiterungen unterstützen, sowie Firefox ab Version 142. Safari wird noch nicht unterstützt.',
  },
  skipLink: 'Zum Inhalt springen',
  nav: {
    label: 'Hauptmenü',
    features: 'Funktionen',
    pricing: 'Preise',
    faq: 'FAQ',
    about: 'Über uns',
    cta: 'Zum Browser hinzufügen',
  },
  hero: {
    eyebrow: 'Browser-Erweiterung · Kostenlos',
    compat: 'Kompatibel mit',
    title: ['Du spielst.', 'TapLens schreibt mit.'],
    lede: 'Ein Match-Tracker für Magic: The Gathering in deinem Browser: Ziehwahrscheinlichkeiten, die Karten und der wahrscheinliche Archetyp des Gegners und wie du in diesem Matchup zuletzt gesidet hast — in einem Overlay, das zum Icon schrumpft, wenn du es nicht brauchst. Kostenlos für alle.',
    cta: 'Zu deinem Browser hinzufügen — kostenlos',
    secondary: 'Funktionen ansehen',
    trust: ['Kein Konto nötig', 'Daten bleiben auf deinem Gerät', 'Chrome · Edge · Brave · Firefox bald'],
    demoCaption:
      'Live-Demo mit Beispieldaten (UW Control gegen Mono-Red, Game 2): Zieh an Rändern oder Ecken, um das Overlay zu skalieren; ganz klein gezogen, per Button oder mit Esc klappt es zur Linse ein.',
  },
  features: {
    title: 'Alles, was du brauchst. Nichts, was du nicht brauchst.',
    lede: 'Jede Funktion hier ist schon in der Erweiterung, kostenlos für alle.',
    soon: 'Demnächst',
    items: [
      {
        kicker: 'Automatisch',
        title: 'Match-Erkennung',
        body: 'Matches, Games, Play oder Draw: erfasst, ohne einen Knopf zu drücken.',
      },
      {
        kicker: 'Echtzeit',
        title: 'In-Game-Overlay',
        body: 'Ziehwahrscheinlichkeiten für dein Deck, die Karten des Gegners mit Kopien und aufgedeckten Handkarten und der wahrscheinliche Archetyp, abgeglichen mit den Decks des Metagames (in Duel Commander am Commander). Lässt sich zum Icon einklappen; probier das warme Tabletop-Theme.',
      },
      {
        kicker: 'Zwischen den Games',
        title: 'Sideboard-Gedächtnis',
        body: 'Gelernt daraus, wie du in jedem Matchup wirklich sidest (Deck, Format, gegnerischer Archetyp), und zwischen den Games angezeigt, neben deinem eigenen Guide und deinen Notizen.',
      },
      {
        kicker: 'Decks',
        title: 'Jedes Deck auf einen Blick',
        body: 'Winrate, Matchup-Aufschlüsselung und Deckliste für jedes Deck, über einen unbegrenzten Verlauf, der auf deinem Gerät bleibt. Füge eine Liste zum Importieren ein, Name und Format werden erkannt; teile ein Deck als Bild.',
      },
      {
        kicker: 'Statistiken',
        title: 'Winrates, die zählen',
        body: 'Gesamt, pro gegnerischem Archetyp sowie auf dem Play vs. auf dem Draw. Bestätige den Archetyp nach dem Match mit einem Klick und füge jedem Match eine Notiz hinzu.',
      },
      {
        kicker: 'Turnier',
        title: 'PDF-Export',
        body: 'Zwei Seiten, fertig zum Ausdrucken: deine Deckliste, dann deine Sideboard-Guides. Auf deinem Gerät erstellt.',
      },
    ],
  },
  privacy: {
    title: 'Datenschutz by Design, nicht als Slogan.',
    body: 'Deine Matches, Decks, Sideboard-Guides und Notizen bleiben in deinem Browser. Anonyme Sideboard-Statistiken sind aus, bis du sie einschaltest, und enthalten nur Karten, Archetypen und Ergebnisse – nie Benutzernamen, nie IP-Adressen.',
    openSource:
      'Du musst uns nicht beim Wort nehmen: TapLens ist Open Source unter der Apache-2.0-Lizenz, also kann jeder prüfen, was es mit deinen Daten macht.',
    openSourceLink: 'Zum Quellcode',
    points: [
      'Keine Tracking-Cookies',
      'Diagnose-Snapshots ohne personenbezogene Daten',
      'Anonyme Statistiken nur mit deiner Zustimmung',
    ],
  },
  pricing: {
    title: 'Kostenlos. Alles.',
    lede: 'Kein Bezahlplan, keine Limits: Jede Funktion, ob schon verfügbar oder demnächst, ist für alle kostenlos.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'für immer',
      note: 'Alle Funktionen, ohne Limits.',
      cta: 'Kostenlos installieren',
      items: [
        'Automatische Match-Erkennung',
        'Overlay mit gegnerischen Karten, Archetyp und Wahrscheinlichkeiten',
        'Unbegrenzter Verlauf auf dem Gerät',
        'Winrate gesamt, pro Deck, Play/Draw',
        'PDF-Deckliste und Sideboard-Guide',
        'Sideboard-Gedächtnis pro Matchup, zwischen den Games angezeigt',
        'Optionales kostenloses Konto mit Cloud-Sync',
        'Bug-Reports mit anonymer Diagnose',
      ],
    },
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
        q: 'Was ist TapLens?',
        a: 'Eine kostenlose Browser-Erweiterung, die deine Matches in Magic: The Gathering im Web-Client endstep.cc erfasst. Sie erkennt Matches und Games selbst, zeigt in einem In-Game-Overlay Ziehwahrscheinlichkeiten sowie die Karten und den wahrscheinlichen Archetyp des Gegners, merkt sich, wie du in jedem Matchup sidest, und speichert Winrates, Decks und Notizen auf deinem Gerät.',
      },
      {
        q: 'Ist TapLens kostenlos?',
        a: 'Ja, vollständig: Es gibt keinen kostenpflichtigen Plan. Jede Funktion, ob schon verfügbar oder als „Demnächst“ markiert, ist für alle kostenlos.',
      },
      {
        q: 'Welche Browser werden unterstützt?',
        a: 'Chrome, Microsoft Edge, Brave und andere Chromium-basierte Browser, die Manifest-V3-Erweiterungen unterstützen. Firefox folgt bald; Safari wird noch nicht unterstützt.',
      },
      {
        q: 'Mit welchem Spiel-Client ist TapLens kompatibel?',
        a: 'TapLens ist kompatibel mit dem Web-Client endstep.cc. Es ist ein unabhängiges Projekt, das weder mit Endstep noch mit Wizards of the Coast verbunden ist oder von ihnen unterstützt wird.',
      },
      {
        q: 'Wo werden meine Daten gespeichert?',
        a: 'In deinem Browser (IndexedDB), auf deinem Gerät: Matches, Decks, Sideboard-Guides und Notizen. Auch das PDF wird dort erstellt. Ein optionales kostenloses Konto zur Synchronisierung zwischen Geräten ist geplant: Es bleibt aus, bis du es einschaltest.',
      },
      {
        q: 'Welche Daten erhebt TapLens?',
        a: 'Nichts, außer du entscheidest dich dafür. Wenn du die anonymen Sideboard-Statistiken in der Erweiterung einschaltest, sendet sie nur die ein- und ausgesideten Karten, Archetypen, Format, Game-Nummer, Play/Draw, Ergebnis und Woche: keine Benutzernamen, keine IP-Adressen, keine Kennungen. Du kannst sie jederzeit ausschalten.',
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
    source: 'Quellcode (Apache-2.0)',
    support: 'Support',
    vat: 'USt-IdNr.',
    rea: 'REA',
    capital: 'Stammkapital',
    disclaimer:
      'TapLens ist ein unabhängiges Projekt und steht in keiner Verbindung zu Endstep oder Wizards of the Coast; es wird von diesen weder gesponsert noch unterstützt. Magic: The Gathering ist eine Marke von Wizards of the Coast LLC.',
    madeBy: 'Ein Produkt von',
  },
  updates: {
    title: 'Versions-Updates',
    hint: 'Eine E-Mail, wenn eine neue Version erscheint. Sonst nichts, und du meldest dich mit einem Klick ab.',
    label: 'E-Mail-Adresse',
    placeholder: 'du@beispiel.de',
    submit: 'Benachrichtigen',
    consent: 'Zuerst senden wir eine Bestätigungs-E-Mail: Erst nach deiner Bestätigung passiert etwas.',
    privacyLink: 'So gehen wir mit deiner Adresse um',
    honeypot: 'Dieses Feld leer lassen',
    page: {
      title: 'Versions-Updates · TapLens',
      description: 'Erhalte eine E-Mail, wenn eine neue Version von TapLens erscheint.',
      heading: 'Versions-Updates erhalten',
      intro: 'Eine E-Mail, wenn eine neue Version von TapLens erscheint, mit allen Änderungen. Sonst nichts.',
      back: 'Zurück zu TapLens',
      checkEmail: {
        title: 'Sieh in dein Postfach',
        body: 'Wenn die Adresse gültig ist, ist eine Bestätigungs-E-Mail unterwegs. Öffne den Link darin innerhalb von 48 Stunden.',
      },
      confirmed: {
        title: 'Abonnement bestätigt',
        body: 'Du erhältst eine E-Mail, sobald eine neue Version von TapLens erscheint. Jede E-Mail enthält einen Abmeldelink.',
      },
      expired: {
        title: 'Dieser Link funktioniert nicht mehr',
        body: 'Bestätigungslinks sind 48 Stunden gültig. Fordere unten einen neuen an.',
      },
      invalid: {
        title: 'Prüfe die Adresse',
        body: 'Das sieht nicht nach einer gültigen E-Mail-Adresse aus. Versuche es unten erneut.',
      },
      busy: {
        title: 'Gerade zu viele Anfragen',
        body: 'Wir begrenzen Bestätigungs-E-Mails, um alle Postfächer zu schützen. Versuche es in einer Stunde erneut.',
      },
      error: {
        title: 'Etwas ist schiefgelaufen',
        body: 'Deine Anfrage ist nicht angekommen. Versuche es in ein paar Minuten erneut.',
      },
      confirm: {
        title: 'Bestätige dein Abonnement',
        body: 'Drücke die Schaltfläche, um bei jeder neuen Version von TapLens eine E-Mail zu erhalten.',
        button: 'Abonnement bestätigen',
        noscript:
          'Zum Bestätigen wird JavaScript benötigt: Aktiviere es für diese Seite und öffne den Link aus der E-Mail erneut.',
      },
    },
  },
  support: {
    title: 'Support · TapLens',
    description: 'Hilfe zu TapLens: Melde einen Bug aus der Erweiterung oder schreib uns.',
    heading: 'Support',
    intro: 'Funktioniert etwas nicht, oder hast du eine Idee? So erreichst du uns am schnellsten.',
    reportHeading: 'Einen Bug aus der Erweiterung melden',
    reportSteps: [
      'Öffne das TapLens-Popup und wähle „Bug melden“.',
      'Prüfe den Diagnose-Snapshot: Er enthält keine personenbezogenen Daten, und nichts wird gesendet, bevor du auf „Report senden“ tippst.',
      'Nach dem Senden siehst du eine Referenz: Bewahre sie auf, falls du nachfragen möchtest.',
    ],
    emailHeading: 'Schreib uns',
    emailBody:
      'Wenn das Senden aus der Erweiterung fehlschlägt oder du lieber eine E-Mail schreibst: Wähle im Bug-Fenster „Kopieren & Support-Seite öffnen“ und füge den kopierten Snapshot in eine E-Mail an uns ein, mit dem, was passiert ist, und deiner Referenz, falls du eine hast. Ideen und Feedback sind unter derselben Adresse willkommen.',
    emailButton: 'E-Mail schreiben',
    emailSubject: 'TapLens Support',
    privacy: 'Wir verwenden deine Adresse und deine Nachricht nur, um dir zu antworten.',
    privacyLink: 'Datenschutzerklärung',
    back: 'Zurück zu TapLens',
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
            'Die TapLens-Erweiterung speichert Match-Verlauf, Decks (Decklisten), Sideboard-Guides und Notizen, die Sideboard-Wechsel, die sie sich für jedes Matchup merkt, Statistiken und Einstellungen ausschließlich in deinem Browser (IndexedDB und `chrome.storage`), einschließlich des Decks und der Sideboard-Wechsel, die sie während deiner Matches aus dem Spiel-Client liest. Diese Daten werden nie an unsere Server gesendet. Der PDF-Export (Deckliste und Sideboard-Guides) wird auf deinem Gerät erstellt.',
          ],
          items: [],
        },
        {
          heading: '3. Verarbeitete Daten, Zwecke und Rechtsgrundlagen',
          paragraphs: [],
          items: [
            '**Anonyme Sideboard-Statistiken** (standardmäßig aus: nur gesendet, wenn du sie in der Erweiterung einschaltest): ein- und ausgesidete Karten, Archetypen (deiner und der des Gegners), Format, Game-Nummer, Play/Draw, Ergebnis und ISO-Woche. Sie enthalten keinen Benutzernamen, keine IP-Adresse und keine Geräte- oder Sitzungskennung und dienen nur der Berechnung der aggregierten Community-Empfehlungen; die IP-Adresse speichern wir nicht zusammen mit ihnen (siehe „Server-Anfrageprotokolle“ unten). Rechtsgrundlage: deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO und Art. 122 des italienischen Datenschutzgesetzes, der Art. 5 Abs. 3 der ePrivacy-Richtlinie umsetzt), die du jederzeit mit demselben Schalter widerrufen kannst, ohne dass frühere Übermittlungen berührt werden. In Firefox werden sie zusätzlich nur gesendet, wenn du die Berechtigung des Browsers zur Datenerhebung erteilst.',
            '**Bug-Reports** (nur auf deine Initiative): Version der Erweiterung, Browsertyp und -version, Diagnoseereignisse, aus denen E-Mail-Adressen, URLs mit Parametern, IP-Adressen und Tokens entfernt wurden, sowie die von dir verfasste Beschreibung. Du kannst den Snapshot vor dem Senden prüfen. Rechtsgrundlage: deine Supportanfrage (Art. 6 Abs. 1 lit. b DSGVO). Nach dem Senden siehst du eine zufällige Referenz, die den Bericht identifiziert, nicht dich. Schreibst du uns stattdessen eine E-Mail (zum Beispiel über die Support-Seite), verwenden wir deine Adresse und deine Nachricht nur, um dir zu antworten.',
            '**Server-Anfrageprotokolle**: Anfragen an unser Backend (anonyme Statistiken, Bug-Reports, Anmeldungen zu Updates) werden von Supabase Edge Functions verarbeitet. Wie jeder Webserver protokolliert Supabase automatisch technische Daten jeder Anfrage, einschließlich IP-Adresse und User-Agent, die wir nur für Sicherheit, Missbrauchsabwehr und Fehlerbehebung einsehen; sie werden innerhalb von 7 Tagen automatisch gelöscht. Wir übernehmen die IP-Adresse nie in unsere Datenbank und verknüpfen sie nie mit dem, was du sendest. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, berechtigtes Interesse an der Sicherheit und dem Betrieb des Dienstes.',
            '**Update-E-Mails**: E-Mail-Adresse, nur mit deiner Einwilligung, die du durch den Link in der E-Mail erteilst, die wir dir nach der Anmeldung senden (Double-Opt-in), und jederzeit über den Link in jeder E-Mail widerrufen kannst (Art. 6 Abs. 1 lit. a DSGVO). Als Nachweis der Einwilligung und gegen Missbrauch speichern wir einen pseudonymen Eintrag: einen Schlüssel-Hash der Adresse (nie die Adresse selbst) mit den Zeitpunkten der Bestätigungs-E-Mails und deiner Bestätigung.',
            '**Website**: Die Website ist statisch und verwendet weder Profiling-Cookies noch Analysetools. Der Hosting-Anbieter kann technische Sicherheitsprotokolle (IP-Adresse, User-Agent) für die unbedingt erforderliche Dauer verarbeiten (Art. 6 Abs. 1 lit. f DSGVO, berechtigtes Interesse an der Sicherheit des Dienstes).',
            '**Aktualisierung des Archetyp-Katalogs**: Höchstens einmal täglich und nie während eines Matches lädt die Erweiterung den öffentlichen Archetyp-Katalog von unserer Website, um Decks und Formate offline zu erkennen. Die Anfrage enthält keine personenbezogenen Daten, Cookies, Kennungen oder Spieldaten; wie bei jedem Website-Besuch kann der Hosting-Anbieter die IP-Adresse in technischen Sicherheitsprotokollen für die unbedingt erforderliche Dauer verarbeiten (Art. 6 Abs. 1 lit. f DSGVO, berechtigtes Interesse an einer aktuellen Funktion und der Sicherheit des Dienstes).',
            '**Metagame von endstep.cc und deine Decks dort**: Höchstens einmal pro Stunde und nur für geänderte Formate liest die Erweiterung die öffentlichen Metagame-Statistiken von endstep.cc (Archetypen und ihre meistgespielten Karten) direkt von endstep.cc, ohne Cookies und ohne Daten über dich, um gegnerische Archetypen mit denselben Namen wie dort zu erkennen. Auf endstep.cc liest sie außerdem die vollständige Liste deiner eigenen gespeicherten Decks, die neu sind oder sich geändert haben, mit der Sitzung, mit der du bereits angemeldet bist; nichts wird an uns gesendet, und die Listen bleiben auf deinem Gerät. endstep.cc ist ein unabhängiger Dritter: Wie bei jeder Anfrage erhält es deine IP-Adresse, nach seiner eigenen Datenschutzerklärung (Art. 6 Abs. 1 lit. f DSGVO, berechtigtes Interesse an den Funktionen, die du nutzt).',
            '**Deine Gegner, deine Matches auf endstep.cc und deine Wertung, nur auf deinem Gerät**: Um dir deine Bilanz gegen einen Gegner zu zeigen, kein Match doppelt zu erfassen und deine Wertung im Zeitverlauf darzustellen, speichert die Erweiterung in deinem Browser: die Kennungen, die endstep.cc deinen Matches gibt; einen schlüsselbasierten Fingerabdruck (Hash) des Benutzernamens deines Gegners statt des Namens selbst, berechnet mit einem auf deinem Gerät erzeugten Zufallsschlüssel, der es nie verlässt, sodass er anderswo nichts bedeutet; und bei gewerteten Matches deine eigene Wertung, Platzierung und den vorläufigen Status zu Beginn des Matches, die sie auf endstep.cc mit der Sitzung liest, mit der du bereits angemeldet bist. Nur auf deinen Wunsch importiert sie deine früheren Matches aus deinem Match-Verlauf auf endstep.cc (Datum, Format, gewertet oder nicht, Spielstand, Ergebnis, Deck und Gegner, Letzterer nur als dieser Fingerabdruck). Benutzernamen werden nur kurz zur Berechnung des Fingerabdrucks verwendet und nie gespeichert. Nichts davon wird an uns gesendet, mit einem Konto synchronisiert oder in die anonymen Statistiken oder Fehlerberichte aufgenommen, und die Fingerabdrücke sind von Sicherungen ausgenommen. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, berechtigtes Interesse an den Funktionen, die du nutzt; du kannst diese Daten jederzeit löschen, indem du deine Matches löschst oder die Erweiterung deinstallierst.',
          ],
        },
        {
          heading: '4. Auftragsverarbeiter und Übermittlungen',
          paragraphs: [
            'Wir setzen Dienstleister als Auftragsverarbeiter nach Art. 28 DSGVO ein: Cloudflare (Website-Hosting), Supabase (anonyme Statistiken, Fehlerberichte und Update-Anmeldungen, EU-Region), Resend (E-Mail-Versand). Übermittlungen außerhalb der EU stützen sich auf das EU-US Data Privacy Framework oder auf Standardvertragsklauseln.',
          ],
          items: [],
        },
        {
          heading: '5. Speicherdauer',
          paragraphs: [
            'Lokale Daten bleiben auf deinem Gerät, bis du die Erweiterung deinstallierst oder sie in den Einstellungen löschst. Anonyme Sideboard-Statistiken werden 12 Monate nach der Woche, auf die sie sich beziehen, automatisch gelöscht. Die E-Mail-Adresse für Updates speichern wir, bis du dich abmeldest oder ihre Löschung verlangst; der Eintrag einer nie bestätigten Anfrage wird nach 30 Tagen gelöscht. Fehlerberichte werden spätestens 12 Monate nach ihrem Abschluss gelöscht. Die Server-Anfrageprotokolle von Supabase werden innerhalb von 7 Tagen gelöscht. Verschlüsselte Sicherungskopien unserer Datenbank werden bei Cloudflare R2 in Europa (Region Osteuropa) gespeichert und nach 30 Tagen gelöscht; aus der Datenbank gelöschte Daten verschwinden so innerhalb von 30 Tagen auch aus den Sicherungskopien. Support-E-Mails bewahren wir nur so lange auf, wie es für die Bearbeitung deiner Anfrage nötig ist.',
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
          paragraphs: [
            'Update-E-Mails sind Personen vorbehalten, die in ihrem Land das Alter der digitalen Einwilligung erreicht haben (Art. 8 DSGVO; in Italien 14 Jahre). Die Erweiterung braucht kein Konto und fragt nicht nach deinem Alter.',
          ],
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
    /** Optional account + sync (ADR-0017): published only with PUBLIC_ACCOUNT_SYNC (lib/legal.ts). */
    privacyAccount: {
      localFirstNote:
        'Ausnahme, nur wenn du es willst: Mit dem optionalen kostenlosen Konto werden die Daten, die du synchronisierst (Matches, Decks und Sideboard-Guides mit ihren Notizen), auch auf unseren Servern gespeichert, damit du sie auf deinen anderen Geräten nutzen kannst (Abschnitt 10).',
      section: {
        heading: '10. Optionales kostenloses Konto und Synchronisierung',
        paragraphs: [
          'Das Konto ist optional und kostenlos: TapLens funktioniert auch ohne es vollständig. Wenn du eines im Popup der Erweiterung anlegst, verarbeiten wir:',
        ],
        items: [
          '**E-Mail-Adresse**, um dir einen 6-stelligen Anmeldecode zu senden und dein Konto zu identifizieren. Sie wird nie für Marketing verwendet und nie anderen Nutzern oder in unserem Admin-Dashboard angezeigt. Rechtsgrundlage: Erbringung des von dir gewünschten Dienstes (Art. 6 Abs. 1 lit. b DSGVO).',
          '**Synchronisierte Daten**: die Matches (gesehene gegnerische Karten, Archetypen, Ergebnisse, Daten und deine Notizen), Decks und Sideboard-Guides, die zwischen deinen Geräten abgeglichen werden. Jeder Datensatz kann nur von deinem Konto gelesen und geändert werden (Row-Level-Security); wir sehen nur aggregierte Zahlen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO. Kennungen von endstep.cc-Matches, Fingerabdrücke von Gegnern und deine Wertung werden nie synchronisiert.',
          '**Sicherheitsdaten des Anmeldedienstes**: Datum der Kontoerstellung und der letzten Anmeldung sowie die IP-Adresse von Anmeldeanfragen in kurzlebigen Sicherheitsprotokollen, um Missbrauch zu verhindern (Art. 6 Abs. 1 lit. f, berechtigtes Interesse an der Sicherheit des Dienstes).',
          '**Auftragsverarbeiter**: Supabase (Datenbank und Authentifizierung, EU-Region) und Resend (Versand der Anmeldecodes). Übermittlungen außerhalb der EU stützen sich auf das EU-US Data Privacy Framework oder auf Standardvertragsklauseln.',
          '**Speicherdauer und Löschung**: Konto und synchronisierte Daten bleiben gespeichert, bis du das Konto löschst. Du kannst es jederzeit im Popup der Erweiterung löschen: Das Konto und alle synchronisierten Datensätze werden sofort gelöscht, die Daten auf deinen Geräten bleiben erhalten.',
          '**Alter**: Das Konto ist Personen vorbehalten, die das Alter der digitalen Einwilligung in ihrem Land erreicht haben (in Italien 14 Jahre).',
        ],
      },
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
            'Die Erweiterung speichert deine Einstellungen (zum Beispiel den Overlay-Zustand, die Sprache oder deine Wahl zu den anonymen Statistiken) in `chrome.storage` auf deinem Gerät. Das sind keine Cookies, und sie werden nicht geteilt.',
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
