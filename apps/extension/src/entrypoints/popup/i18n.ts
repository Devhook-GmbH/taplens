const en = {
  title: 'Your matches',
  matches: 'Matches',
  winRate: 'Win rate',
  onThePlay: 'On the play',
  onTheDraw: 'On the draw',
  empty: 'No matches yet. Start a game and TapLens will track it automatically.',
  telemetry: 'Share anonymous sideboard stats',
  telemetryHint: 'Only cards, archetypes and results. No usernames, no IP.',
  reportBug: 'Report a bug',
  snapshotTitle: 'Diagnostic snapshot (no personal data)',
  copyAndOpen: 'Copy & open report form',
  copied: 'Copied — paste it in the form',
  website: 'Website',
  statsError: 'Stats are unavailable right now. Your matches are safe — try reopening TapLens.',
  retry: 'Retry',
  snapshotError: 'Could not build the diagnostic snapshot. Try again in a moment.',
  copyError: 'Copy failed — select the text above and copy it manually.',
};
type Strings = typeof en;
const it: Strings = {
  title: 'Le tue partite',
  matches: 'Partite',
  winRate: 'Winrate',
  onThePlay: 'Di mano',
  onTheDraw: 'Di pesca',
  empty: 'Ancora nessuna partita. Inizia a giocare: TapLens la traccerà in automatico.',
  telemetry: 'Condividi statistiche anonime sulle sidate',
  telemetryHint: 'Solo carte, archetipi ed esiti. Niente nomi utente, niente IP.',
  reportBug: 'Segnala un bug',
  snapshotTitle: 'Snapshot diagnostico (nessun dato personale)',
  copyAndOpen: 'Copia e apri il modulo',
  copied: 'Copiato — incollalo nel modulo',
  website: 'Sito web',
  statsError: 'Statistiche non disponibili al momento. Le tue partite sono al sicuro: riapri TapLens.',
  retry: 'Riprova',
  snapshotError: 'Impossibile generare lo snapshot diagnostico. Riprova tra poco.',
  copyError: 'Copia non riuscita: seleziona il testo qui sopra e copialo a mano.',
};

export const strings: Strings = navigator.language.toLowerCase().startsWith('it') ? it : en;
export const locale = navigator.language;
