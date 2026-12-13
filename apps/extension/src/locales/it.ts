import type { ExtensionMessages } from './types';

export const it: ExtensionMessages = {
  store: {
    name: 'TapLens — Tracker partite di Magic',
    description:
      'Traccia in automatico le partite di Magic: The Gathering. Archetipo avversario e probabilità di pescata. Compatibile con endstep.cc.',
  },
  popup: {
    title: 'Le tue partite',
    matches: 'Partite',
    winRate: 'Winrate',
    onThePlay: 'Di mano',
    onTheDraw: 'Di pesca',
    empty: 'Ancora nessuna partita. Inizia a giocare: TapLens la traccerà in automatico.',
    telemetry: 'Condividi statistiche anonime sulle sidate',
    telemetryHint:
      'Disattivate finché non le attivi. Solo carte, archetipi ed esiti: niente nomi utente, niente IP.',
    language: 'Lingua',
    languageAuto: 'Automatica (browser)',
    reportBug: 'Segnala un bug',
    reportTitle: 'Segnala un bug',
    close: 'Chiudi',
    snapshotTitle: 'Snapshot diagnostico (nessun dato personale)',
    copyAndOpen: 'Copia e apri il modulo',
    copied: 'Copiato — incollalo nel modulo',
    website: 'Sito web',
    statsError: 'Statistiche non disponibili al momento. Le tue partite sono al sicuro: riapri TapLens.',
    retry: 'Riprova',
    snapshotError: 'Impossibile generare lo snapshot diagnostico. Riprova tra poco.',
    copyError: 'Copia non riuscita: seleziona il testo qui sopra e copialo a mano.',
    description: 'Cosa è successo? (facoltativo)',
    descriptionHint: 'Email, link con parametri e token vengono rimossi automaticamente.',
    send: 'Invia segnalazione',
    sending: 'Invio…',
    sent: 'Grazie, segnalazione inviata.',
    sendError: 'Invio non riuscito. Riprova, oppure copia lo snapshot e usa il modulo.',
  },
};
