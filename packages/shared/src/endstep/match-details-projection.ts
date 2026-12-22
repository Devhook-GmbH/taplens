import { normalizeFormatName } from '../metagame/format-detection.ts';
import { API_CONTRACT } from './contract.ts';
import { MAX_OWN_CARDS, type PublicGameMessage } from './protocol.ts';

/**
 * Strict allow-list projection of the client's match details response (ADR-0025). Runs inside the
 * page (MAIN world) BEFORE anything crosses the bridge, so it is dependency-free and builds brand-new
 * objects from primitive fields only:
 *  - the match format, only as one of our format names (normalizeFormatName);
 *  - the viewer's OWN main deck registered for the match, one card name per copy, as name → copies;
 *  - whether any participant is a bot (their `isBot` flags only, ADR-0060);
 *  - the games per match (ADR-0061) and whether the match is ranked (ADR-0062).
 * Usernames, ratings, ids, the lobby and the server's state fingerprint (which covers the opponent's
 * hidden hand) are never read. Never throws; anything unexpected yields nothing.
 */

const MAX_NAME = 200;

type Dict = Readonly<Record<string, unknown>>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);

const cardName = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const name = v.trim();
  return name.length > 0 && name.length <= MAX_NAME ? name : null;
};

/** One card name per copy → name → copies (first spelling kept); null when any entry is unusable. */
const ownDeck = (v: unknown): Array<{ name: string; count: number }> | null => {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_OWN_CARDS) return null;
  const counts = new Map<string, { name: string; count: number }>();
  for (const entry of v) {
    const name = cardName(entry);
    if (name === null) return null;
    const key = name.toLowerCase();
    const current = counts.get(key);
    if (current) current.count++;
    else counts.set(key, { name, count: 1 });
  }
  return [...counts.values()];
};

export const projectMatchDetails = (raw: unknown): PublicGameMessage[] => {
  try {
    if (!isDict(raw)) return [];
    const out: PublicGameMessage[] = [];
    for (const key of API_CONTRACT.formatKeys) {
      const format = normalizeFormatName(raw[key]);
      if (format) {
        out.push({ kind: 'match-format', format });
        break;
      }
    }
    const mainboard = ownDeck(raw[API_CONTRACT.ownDeckKey]);
    if (mainboard) out.push({ kind: 'own-decklist', mainboard });
    // Games per match (ADR-0061): a Bo1 ends with its game even when no score ever comes. Ranked or
    // casual (ADR-0062): the boolean alone.
    const games = raw[API_CONTRACT.gamesPerMatchKey];
    const ranked = raw[API_CONTRACT.rankedKey];
    const setup = {
      ...(typeof games === 'number' && Number.isInteger(games) && games >= 1 && games <= 5
        ? { gamesPerMatch: games }
        : {}),
      ...(typeof ranked === 'boolean' ? { ranked } : {}),
    };
    if (Object.keys(setup).length > 0) out.push({ kind: 'match-setup', ...setup });
    // Only each participant's bot flag (ADR-0060): a practice match. Said either way, so a later
    // human match in the same page never inherits an earlier bot flag.
    const participants = raw[API_CONTRACT.participantsKey];
    if (Array.isArray(participants) && participants.length > 0 && participants.length <= 8)
      out.push({
        kind: 'match-players',
        vsBot: participants.some((p) => isDict(p) && p[API_CONTRACT.botFlagKey] === true),
      });
    return out;
  } catch {
    return [];
  }
};
