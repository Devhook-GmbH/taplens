/**
 * English master for the extension: store listing (generated into `_locales/<lang>/messages.json`
 * at build time; name ≤ 75 chars, description ≤ 132) and popup UI. Other languages must match it.
 */
export const en = {
  store: {
    name: 'TapLens — Magic match tracker',
    description:
      'Automatic Magic: The Gathering match tracking, opponent archetype and draw odds. Compatible with endstep.cc.',
  },
  popup: {
    title: 'Your matches',
    matches: 'Matches',
    winRate: 'Win rate',
    onThePlay: 'On the play',
    onTheDraw: 'On the draw',
    empty: 'No matches yet. Start a game and TapLens will track it automatically.',
    telemetry: 'Share anonymous sideboard stats',
    telemetryHint: 'Off unless you turn it on. Only cards, archetypes and results: no usernames, no IP.',
    language: 'Language',
    languageAuto: 'Automatic (browser)',
    reportBug: 'Report a bug',
    reportTitle: 'Report a bug',
    close: 'Close',
    snapshotTitle: 'Diagnostic snapshot (no personal data)',
    copyAndOpen: 'Copy & open report form',
    copied: 'Copied — paste it in the form',
    website: 'Website',
    statsError: 'Stats are unavailable right now. Your matches are safe — try reopening TapLens.',
    retry: 'Retry',
    snapshotError: 'Could not build the diagnostic snapshot. Try again in a moment.',
    copyError: 'Copy failed — select the text above and copy it manually.',
    description: 'What happened? (optional)',
    descriptionHint: 'E-mails, links with parameters and tokens are removed automatically.',
    send: 'Send report',
    sending: 'Sending…',
    sent: 'Thanks — your report was sent.',
    sendError: 'Sending failed. Try again, or copy the snapshot and use the report form.',
  },
} as const;
