import type { Match } from '../schemas/match.ts';

/**
 * Match fields that never leave this device (ADR-0063): the client's ids of the match, the keyed
 * fingerprint of the opponent and the player's own rating. Never synced, never in telemetry,
 * diagnostics or bug reports.
 */
export const DEVICE_ONLY_MATCH_FIELDS = [
  'endstepMatchId',
  'endstepHistoryId',
  'opponentKey',
  'rating',
] as const;
type DeviceOnly = (typeof DEVICE_ONLY_MATCH_FIELDS)[number];

/** The match as it may leave the device (account sync): without the device-only fields. */
export const withoutDeviceOnly = (match: Match): Omit<Match, DeviceOnly> => {
  const { endstepMatchId: _a, endstepHistoryId: _b, opponentKey: _c, rating: _d, ...shared } = match;
  return shared;
};

/** A match back from the sync, with this device's own fields kept from the local copy. */
export const keepDeviceOnly = (incoming: Match, local: Match | undefined): Match => {
  const shared = withoutDeviceOnly(incoming);
  if (!local) return shared;
  const kept: Partial<Pick<Match, DeviceOnly>> = {};
  for (const field of DEVICE_ONLY_MATCH_FIELDS)
    if (local[field] !== undefined) Object.assign(kept, { [field]: local[field] });
  return { ...shared, ...kept };
};

/** The match as a backup carries it: the opponent's fingerprint means nothing without this device's key. */
export const forBackup = (match: Match): Match => {
  const { opponentKey: _key, ...rest } = match;
  return rest;
};

/**
 * Of two records of the same match (two tabs, ADR-0060/0063), the fuller one: more sideboarding
 * recorded (only the playing tab sees the viewer's answers), then more games, then more opponent cards.
 * The first wins a tie. Its local id, note and device-only fields are kept from `kept`.
 */
export const fullerMatch = (kept: Match, other: Match): Match => {
  const score = (m: Match) => [
    m.games.filter((g) => g.sideboardPlan).length,
    m.games.length,
    m.games.reduce((n, g) => n + g.opponentCardsSeen.length, 0),
  ];
  const [a, b] = [score(kept), score(other)];
  const first = a.findIndex((v, i) => v !== b[i]);
  if (first === -1 || (b[first] ?? 0) <= (a[first] ?? 0)) return kept;
  const device: Partial<Pick<Match, DeviceOnly>> = {};
  for (const field of DEVICE_ONLY_MATCH_FIELDS) {
    const value = kept[field] ?? other[field];
    if (value !== undefined) Object.assign(device, { [field]: value });
  }
  return { ...other, ...device, id: kept.id, ...(kept.note ? { note: kept.note } : {}) };
};

/** Records of one match saved apart (two tabs): six hours apart at most, as a safeguard. */
const TWIN_WINDOW_MS = 6 * 3_600_000;

/**
 * What to store for `incoming` (ADR-0063): when another record has the same client match id (another
 * tab, a reload), that record, kept under its own id, from the fuller of the two; else `incoming`.
 */
export const collapseTwin = (existing: readonly Match[], incoming: Match): Match => {
  const id = incoming.endstepMatchId;
  if (!id) return incoming;
  const at = Date.parse(incoming.startedAt);
  const twin = existing.find(
    (m) =>
      m.id !== incoming.id &&
      m.endstepMatchId === id &&
      Math.abs(Date.parse(m.startedAt) - at) <= TWIN_WINDOW_MS,
  );
  return twin ? fullerMatch(twin, incoming) : incoming;
};
