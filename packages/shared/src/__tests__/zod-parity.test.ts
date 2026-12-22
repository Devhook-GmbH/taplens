import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseAdminEmails } from '../domain/admin.ts';
import { sanitizeBugReportSubmission, toBugReport } from '../domain/bug-report.ts';
import { BackupEnvelopeSchema, parseBackup } from '../domain/history.ts';
import { ExtensionEnvSchema } from '../env/extension.ts';
import { parseEnv } from '../env/parse.ts';
import { booleanFlag, italianVatId, optionalText, publishableKey, secureUrl } from '../env/primitives.ts';
import { ChromeWebStoreAuthEnvSchema, ReleaseEmailEnvSchema } from '../env/release.ts';
import { WebEnvSchema } from '../env/web.ts';
import { LocalePreferenceSchema, LocaleSchema, translationIssues } from '../i18n/schema.ts';
import {
  AdminErrorSchema,
  AdminOverviewSchema,
  AdminRequestSchema,
  BugReportListSchema,
  BugReportUpdateSchema,
} from '../schemas/admin.ts';
import { ArchetypeSchema } from '../schemas/archetype.ts';
import { BugReportSchema, BugReportSubmissionSchema } from '../schemas/bug-report.ts';
import { CardEntrySchema, CardNameSchema, FormatSchema } from '../schemas/card.ts';
import { DeckSchema } from '../schemas/deck.ts';
import { DiagnosticSnapshotSchema } from '../schemas/diagnostics.ts';
import { SideboardGuideSchema } from '../schemas/guide.ts';
import { GameSchema, MatchSchema } from '../schemas/match.ts';
import { SideboardTelemetryEventSchema } from '../schemas/telemetry.ts';
import { useEnglishErrors } from '../zod.ts';

// What every runtime entry point does first (extension, admin page, Edge Functions).
useEnglishErrors();

/**
 * Validation contract fingerprint. Every exported schema runs against a valid sample plus a few
 * thousand generated mutations (each key removed, replaced by values of every other type, unknown
 * keys, nested mutations, oversized arrays); the outcome (success, parsed data, every issue with its
 * code, path, bounds and message) is hashed per schema. Captured with classic `zod` before the move to
 * `zod/mini`: an unchanged snapshot proves identical rules, error shapes, messages and allow-lists.
 * A deliberate schema change updates the snapshot (`vitest -u`) in the same, reviewed commit.
 */

const UUID = '4b5c8a2e-1f3d-4c6e-9a7b-2d8e0f1a3b5c';
const TS = '2026-12-08T10:00:00.000Z';
const WEIRD: readonly unknown[] = [
  undefined,
  null,
  0,
  -1,
  1.5,
  250,
  251,
  1e9,
  Number.NaN,
  '',
  '  ',
  ' padded ',
  'x',
  'x'.repeat(201),
  true,
  false,
  [],
  {},
  TS,
  '2026-12-08',
  '2026-12-08 10:00:00+00',
  UUID,
  'not-a-uuid',
  'a@b.co',
  'https://x.test/',
  'http://localhost:1',
  'http://x.test',
  'true',
  'false',
  'sb_secret_x',
  're_key',
  '2026-W49',
  'modern',
];

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const variants = (sample: unknown, depth = 0): unknown[] => {
  const out: unknown[] = [sample, ...WEIRD];
  if (depth > 2) return out;
  if (isPlainObject(sample)) {
    out.push({ ...sample, extra: 1 });
    for (const key of Object.keys(sample)) {
      const { [key]: _removed, ...rest } = sample;
      out.push(rest);
      for (const v of variants(sample[key], depth + 1)) out.push({ ...sample, [key]: v });
    }
  } else if (Array.isArray(sample) && sample.length > 0) {
    out.push(Array.from({ length: 301 }, () => sample[0]));
    for (const v of variants(sample[0], depth + 1)) out.push([v, ...sample.slice(1)]);
  }
  return out;
};

const encode = (value: unknown): string =>
  JSON.stringify(value, (_k, v: unknown) => {
    if (v === undefined) return '__undefined__';
    if (typeof v === 'number' && !Number.isFinite(v)) return `__${String(v)}__`;
    if (typeof v === 'bigint') return `__${String(v)}n__`;
    return v;
  });

interface Parser {
  safeParse(input: unknown): { success: boolean; data?: unknown; error?: { issues: unknown[] } };
}

const fingerprint = (schema: Parser, sample: unknown): { cases: number; ok: number; sha256: string } => {
  const hash = createHash('sha256');
  let ok = 0;
  const cases = variants(sample);
  for (const input of cases) {
    const result = schema.safeParse(input);
    if (result.success) ok += 1;
    const line = encode(
      result.success ? { ok: true, data: result.data } : { ok: false, issues: result.error?.issues },
    );
    hash.update(line);
    hash.update('\n');
  }
  return { cases: cases.length, ok, sha256: hash.digest('hex') };
};

const entry = { name: 'Lightning Bolt', count: 4 };
const snapshot = {
  extensionVersion: '0.1.0',
  browser: 'chrome',
  browserMajorVersion: 131,
  contractVersion: '2026.12.08',
  overlayCollapsed: false,
  matchesStored: 3,
  events: [{ ts: TS, level: 'warn', code: 'storage.corrupt-row', message: 'row skipped' }],
};
const report = { id: UUID, createdAt: TS, status: 'open', resolvedAt: null, description: 'd', snapshot };
const deck = {
  id: UUID,
  name: 'Burn',
  format: 'modern',
  archetypeId: 'modern-burn',
  mainboard: [entry],
  sideboard: [entry],
  createdAt: TS,
  updatedAt: TS,
};
const game = {
  number: 2,
  onThePlay: true,
  result: 'win',
  opponentCardsSeen: ['Tarmogoyf'],
  sideboardPlan: { in: [entry], out: [entry] },
};
const match = {
  id: UUID,
  startedAt: TS,
  endedAt: TS,
  format: 'modern',
  deckId: UUID,
  opponentArchetypeId: 'modern-tron',
  games: [game],
  result: 'win',
};
const web = {
  PUBLIC_SITE_URL: 'https://example.test/',
  PUBLIC_CHROME_WEB_STORE_URL: 'https://chromewebstore.google.com/detail/x',
  PUBLIC_FIREFOX_ADD_ONS_URL: 'https://addons.mozilla.org/addon/x',
  PUBLIC_COMPANY_LEGAL_NAME: 'Example S.r.l.',
  PUBLIC_COMPANY_VAT_ID: '00000000000',
  PUBLIC_COMPANY_ADDRESS: 'Via Esempio 1',
  PUBLIC_COMPANY_REA: 'RM-1',
  PUBLIC_COMPANY_SHARE_CAPITAL: '',
  PUBLIC_COMPANY_URL: 'https://company.example.test',
  PUBLIC_CONTACT_EMAIL: 'hello@example.test',
  PUBLIC_PRIVACY_EMAIL: 'privacy@example.test',
  PUBLIC_SUPABASE_URL: 'https://db.example.test',
  PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  PUBLIC_ACCOUNT_SYNC: 'true',
};
const ext = {
  WXT_SITE_URL: 'https://example.test',
  WXT_API_BASE_URL: 'https://api.example.test/functions/v1/',
  WXT_SUPABASE_URL: 'http://127.0.0.1:54321',
  WXT_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  WXT_COMPANY_NAME: 'Example Company S.r.l.',
  WXT_COMPANY_URL: 'https://company.example.test',
  WXT_FIREFOX_ADDON_ID: 'addon@example.test',
  WXT_ACCOUNT_SYNC: 'false',
};
const release = {
  RESEND_API_KEY: 're_test',
  RESEND_SEGMENT_ID: 'seg',
  RESEND_FROM: 'TapLens <news@example.test>',
  SITE_URL: 'https://example.test',
  RELEASE_TAG: 'extension-v0.3.0',
  RELEASE_NOTES: 'notes',
  DRY_RUN: 'true',
};
const telemetry = {
  schemaVersion: 1,
  isoWeek: '2026-W49',
  format: 'modern',
  playerArchetypeId: 'modern-burn',
  opponentArchetypeId: 'modern-tron',
  gameNumber: 2,
  onThePlay: false,
  sideIn: [entry],
  sideOut: [entry],
  result: 'loss',
};
const overview = {
  generatedAt: TS,
  accounts: { total: 200, active7d: 40, active30d: 90 },
  matches: { telemetryGames: 1234, syncedMatches: 321 },
  archetypes: [{ archetypeId: 'tron', games: 300, wins: 140 }],
  sideboardWeeks: [{ isoWeek: '2026-W49', events: 99 }],
  topSideInCards: [{ name: 'Path to Exile', copies: 12 }],
  bugReports: { open: 2, resolved: 5 },
};
const master = { a: 'Hello {name}', list: ['one', 'two'], nested: { b: 'x' } };

const CASES: ReadonlyArray<readonly [string, Parser, unknown]> = [
  ['AdminOverviewSchema', AdminOverviewSchema, overview],
  ['AdminRequestSchema.overview', AdminRequestSchema, { action: 'overview' }],
  ['AdminRequestSchema.list', AdminRequestSchema, { action: 'bug-reports.list', status: 'all', limit: 100 }],
  [
    'AdminRequestSchema.set',
    AdminRequestSchema,
    { action: 'bug-reports.set-status', id: UUID, status: 'resolved' },
  ],
  ['BugReportListSchema', BugReportListSchema, { reports: [report], skipped: 1 }],
  ['BugReportUpdateSchema', BugReportUpdateSchema, { report }],
  ['AdminErrorSchema', AdminErrorSchema, { error: 'forbidden' }],
  [
    'ArchetypeSchema',
    ArchetypeSchema,
    { id: 'a', name: 'A', format: 'pauper', signature: [{ name: 'Atog', weight: 0.5 }] },
  ],
  ['BugReportSubmissionSchema', BugReportSubmissionSchema, { snapshot, description: '  text  ' }],
  ['BugReportSchema', BugReportSchema, report],
  ['CardNameSchema', CardNameSchema, ' Lightning Bolt '],
  ['CardEntrySchema', CardEntrySchema, entry],
  ['FormatSchema', FormatSchema, 'legacy'],
  ['DeckSchema', DeckSchema, deck],
  ['DiagnosticSnapshotSchema', DiagnosticSnapshotSchema, snapshot],
  [
    'SideboardGuideSchema',
    SideboardGuideSchema,
    {
      id: UUID,
      deckId: UUID,
      opponentArchetypeId: 'x',
      plan: { in: [entry], out: [] },
      notes: 'n',
      updatedAt: TS,
    },
  ],
  ['GameSchema', GameSchema, game],
  ['MatchSchema', MatchSchema, match],
  ['SideboardTelemetryEventSchema', SideboardTelemetryEventSchema, telemetry],
  [
    'BackupEnvelopeSchema',
    BackupEnvelopeSchema,
    {
      app: 'taplens',
      version: 2,
      exportedAt: TS,
      matches: [match],
      decks: [deck],
      guides: [],
      customArchetypes: [{ id: 'custom:modern:abc123', name: 'Jund Lands', format: 'modern' }],
      activeDeckId: '',
    },
  ],
  ['WebEnvSchema', WebEnvSchema, web],
  ['ExtensionEnvSchema', ExtensionEnvSchema, ext],
  ['ReleaseEmailEnvSchema', ReleaseEmailEnvSchema, release],
  [
    'ChromeWebStoreAuthEnvSchema',
    ChromeWebStoreAuthEnvSchema,
    { CWS_CLIENT_ID: 'a-b.apps.googleusercontent.com', CWS_CLIENT_SECRET: 's', CWS_REFRESH_TOKEN: 't' },
  ],
  ['secureUrl', secureUrl, 'https://x.test/path/'],
  ['optionalText', optionalText, ' text '],
  ['italianVatId', italianVatId, 'IT00000000000'],
  ['booleanFlag', booleanFlag, 'true'],
  ['publishableKey', publishableKey, 'sb_publishable_x'],
  ['LocaleSchema', LocaleSchema, 'it'],
  ['LocalePreferenceSchema', LocalePreferenceSchema, 'auto'],
];

/** Domain functions whose output is built from validation results (messages included). */
const DOMAIN: ReadonlyArray<readonly [string, (input: unknown) => unknown, unknown]> = [
  [
    'sanitizeBugReportSubmission',
    sanitizeBugReportSubmission,
    { snapshot, description: 'mail me at a@b.co' },
  ],
  [
    'toBugReport',
    toBugReport,
    {
      id: UUID,
      created_at: '2026-12-08 10:00:00+00',
      status: 'open',
      resolved_at: null,
      description: null,
      snapshot,
    },
  ],
  [
    'translationIssues',
    (c) => translationIssues(master, c, 'xx'),
    { a: 'Ciao {name}', list: ['uno', 'due'], nested: { b: 'y' } },
  ],
  [
    'parseEnv.web',
    (c) => {
      try {
        return parseEnv(WebEnvSchema, c as Record<string, unknown>, 'web');
      } catch (e) {
        return String(e);
      }
    },
    web,
  ],
  [
    'parseEnv.release',
    (c) => {
      try {
        return parseEnv(ReleaseEmailEnvSchema, c as Record<string, unknown>, 'r');
      } catch (e) {
        return String(e);
      }
    },
    release,
  ],
  [
    'parseAdminEmails',
    (c) => [...parseAdminEmails(typeof c === 'string' ? c : undefined)],
    'a@b.co, x, B@C.io',
  ],
  [
    'parseBackup',
    (c) => parseBackup(encode(c)),
    {
      app: 'taplens',
      version: 2,
      exportedAt: TS,
      matches: [match],
      decks: [deck],
      guides: [],
      customArchetypes: [{ id: 'custom:modern:abc123', name: 'Jund Lands', format: 'modern' }],
      activeDeckId: '',
    },
  ],
];

describe('validation contract fingerprint (zod → zod/mini parity)', () => {
  it.each(CASES)('%s', (_name, schema, sample) => {
    expect(fingerprint(schema, sample)).toMatchSnapshot();
  });

  it.each(DOMAIN)('%s', (_name, run, sample) => {
    const parser: Parser = { safeParse: (input) => ({ success: true, data: run(input) }) };
    expect(fingerprint(parser, sample)).toMatchSnapshot();
  });
});
