import type { AdminOverview, BugReport } from '@taplens/shared';

/** Shared test fixtures (unit tests). Synthetic data only — no real person or account. */
export const fixtureOverview: AdminOverview = {
  generatedAt: '2026-12-08T10:00:00.000Z',
  accounts: { total: 200, active7d: 40, active30d: 90 },
  matches: { telemetryGames: 1234, syncedMatches: 321 },
  plans: { free: 150, proMonthly: 30, proLifetime: 20, activePro: 45 },
  archetypes: [
    { archetypeId: 'modern-tron', games: 300, wins: 140 },
    { archetypeId: 'modern-murktide', games: 120, wins: 70 },
  ],
  sideboardWeeks: [{ isoWeek: '2026-W49', events: 99 }],
  topSideInCards: [{ name: 'Path to Exile', copies: 12 }],
  bugReports: { open: 1, resolved: 0 },
  conversionRate: 0.225,
};

export const fixtureReport: BugReport = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  createdAt: '2026-12-08T09:30:00.000Z',
  status: 'open',
  resolvedAt: null,
  description: 'Overlay froze after game 2',
  snapshot: {
    extensionVersion: '0.1.0',
    browser: 'chrome',
    browserMajorVersion: 131,
    contractVersion: '2026.12.08',
    overlayCollapsed: false,
    matchesStored: 7,
    events: [
      {
        ts: '2026-12-08T09:29:00.000Z',
        level: 'error',
        code: 'storage.quota-exceeded',
        message: 'match not saved',
      },
    ],
  },
};
