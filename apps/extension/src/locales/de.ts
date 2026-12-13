import type { ExtensionMessages } from './types';

export const de: ExtensionMessages = {
  store: {
    name: 'TapLens — Magic-Match-Tracker',
    description:
      'Trackt deine Matches in Magic: The Gathering automatisch, mit gegnerischem Archetyp und Ziehchancen. Kompatibel mit endstep.cc.',
  },
  popup: {
    title: 'Deine Matches',
    matches: 'Matches',
    winRate: 'Winrate',
    onThePlay: 'Auf dem Play',
    onTheDraw: 'Auf dem Draw',
    empty: 'Noch keine Matches. Starte ein Game und TapLens trackt es automatisch.',
    telemetry: 'Anonyme Sideboard-Statistiken teilen',
    telemetryHint:
      'Aus, bis du es einschaltest. Nur Karten, Archetypen und Ergebnisse: keine Benutzernamen, keine IP.',
    language: 'Sprache',
    languageAuto: 'Automatisch (Browser)',
    reportBug: 'Bug melden',
    reportTitle: 'Bug melden',
    close: 'Schließen',
    snapshotTitle: 'Diagnose-Snapshot (keine personenbezogenen Daten)',
    copyAndOpen: 'Kopieren & Formular öffnen',
    copied: 'Kopiert — füge es ins Formular ein',
    website: 'Website',
    statsError: 'Statistiken sind gerade nicht verfügbar. Deine Matches sind sicher — öffne TapLens erneut.',
    retry: 'Erneut versuchen',
    snapshotError: 'Der Diagnose-Snapshot konnte nicht erstellt werden. Versuch es gleich noch einmal.',
    copyError: 'Kopieren fehlgeschlagen — markiere den Text oben und kopiere ihn manuell.',
    description: 'Was ist passiert? (optional)',
    descriptionHint: 'E-Mail-Adressen, Links mit Parametern und Tokens werden automatisch entfernt.',
    send: 'Report senden',
    sending: 'Wird gesendet…',
    sent: 'Danke — dein Report wurde gesendet.',
    sendError: 'Senden fehlgeschlagen. Versuch es erneut oder kopiere den Snapshot und nutze das Formular.',
  },
};
