import * as z from 'zod/mini';
import { cardFaceKeys } from '../metagame/card-key.ts';
import type { Archetype } from '../schemas/archetype.ts';
import { type CardEntry, CardNameSchema } from '../schemas/card.ts';
import type { Deck } from '../schemas/deck.ts';
import { formatDisplayName } from '../schemas/formats.ts';
import type { SideboardGuide } from '../schemas/guide.ts';
import type { SideboardPlan } from '../schemas/match.ts';
import { isOtherArchetype } from '../schemas/other-archetype.ts';
import { currentList } from './deck-lists.ts';

/**
 * AI-assisted sideboard guide import (ADR-0066): the player copies a prompt written for ONE deck,
 * asks the AI assistant of their choice to turn a guide (article, post, transcript) into JSON, and
 * pastes the answer back. Nothing here talks to a network: TapLens only writes the prompt and reads
 * the pasted text, which is untrusted input — size-capped, parsed with JSON.parse (never evaluated),
 * validated by a schema, and matched card by card against the deck before the player confirms.
 */

/** Longest answer accepted (a 40-matchup guide with notes is well under 60 000 characters). */
export const MAX_GUIDE_IMPORT_CHARS = 100_000;
/** Most matchups one import may hold. */
export const MAX_GUIDE_IMPORT_MATCHUPS = 40;
/** Longest note kept per matchup (the guide schema's limit). */
const MAX_NOTES = 1000;
/** Most archetype names the prompt lists (a format's catalogue is far shorter). */
const MAX_PROMPT_ARCHETYPES = 150;

// Lenient where an assistant adds harmless extras (unknown keys are dropped, never stored), strict
// on everything that is kept: names, counts, list sizes, note length.
const ImportCardSchema = z.object({
  name: CardNameSchema,
  count: z.number().check(z.int(), z.gte(1), z.lte(250)),
});
const ImportMatchupSchema = z.object({
  opponent: z.string().check(z.trim(), z.minLength(1), z.maxLength(80)),
  in: z.array(ImportCardSchema).check(z.maxLength(30)),
  out: z.array(ImportCardSchema).check(z.maxLength(30)),
  notes: z.optional(z.string().check(z.maxLength(MAX_NOTES))),
});
export const GuideImportSchema = z.object({
  deck: z.optional(z.string().check(z.maxLength(200))),
  matchups: z.array(ImportMatchupSchema).check(z.minLength(1), z.maxLength(MAX_GUIDE_IMPORT_MATCHUPS)),
});
export type GuideImport = z.infer<typeof GuideImportSchema>;

export type SchemaProblem = 'missing' | 'type' | 'range';

export type GuideImportError =
  | { readonly kind: 'empty' }
  | { readonly kind: 'too-large'; readonly max: number }
  /** No `{` at all: prose, a link or the prompt itself was pasted. */
  | { readonly kind: 'no-json' }
  /** The JSON never closes: the answer was cut off. */
  | { readonly kind: 'truncated' }
  | { readonly kind: 'syntax'; readonly line: number | null; readonly column: number | null }
  | {
      readonly kind: 'schema';
      /** The first few problems, by JSON path (`matchups[2].in[0].count`). */
      readonly issues: readonly { readonly path: string; readonly problem: SchemaProblem }[];
    };

export type GuideImportParse =
  | {
      readonly ok: true;
      readonly value: GuideImport;
      /** Only parsed after fixing typographic quotes or trailing commas: worth a second look. */
      readonly repaired: boolean;
    }
  | { readonly ok: false; readonly error: GuideImportError };

/**
 * Where the JSON value starts and ends in the pasted text: inside a ``` fence if there is one, from
 * the first `{` or `[` to its matching bracket (strings and escapes respected). A scan, no regular
 * expression: linear on any input.
 */
const jsonSpan = (text: string): { start: number; end: number } | 'none' | 'open' => {
  let from = 0;
  let to = text.length;
  const fence = text.indexOf('```');
  if (fence >= 0) {
    const body = text.indexOf('\n', fence);
    const close = body < 0 ? -1 : text.indexOf('```', body);
    if (body >= 0 && close >= 0) {
      from = body + 1;
      to = close;
    }
  }
  let start = -1;
  for (let i = from; i < to; i++) {
    const c = text[i];
    if (c === '{' || c === '[') {
      start = i;
      break;
    }
  }
  if (start < 0) return 'none';
  let depth = 0;
  let inString = false;
  for (let i = start; i < to; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return { start, end: i + 1 };
    }
  }
  return 'open';
};

/** Commas right before a closing bracket, outside strings (a common hand-edit slip). */
const dropTrailingCommas = (json: string): string => {
  let out = '';
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i] ?? '';
    if (inString) {
      out += c;
      if (c === '\\') out += json[++i] ?? '';
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    if (c === ',') {
      let j = i + 1;
      while (j < json.length && /\s/.test(json[j] ?? '')) j++;
      if (json[j] === '}' || json[j] === ']') continue;
    }
    out += c;
  }
  return out;
};

/** Line and column of a JSON.parse failure, from the message of any engine (or null). */
const syntaxPosition = (json: string, message: string): { line: number | null; column: number | null } => {
  const lineCol = /line (\d+) column (\d+)/.exec(message);
  if (lineCol) return { line: Number(lineCol[1]), column: Number(lineCol[2]) };
  const position = /position (\d+)/.exec(message);
  if (!position) return { line: null, column: null };
  const before = json.slice(0, Number(position[1])).split('\n');
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
};

const tryParse = (json: string): { ok: true; value: unknown } | { ok: false; message: string } => {
  try {
    return { ok: true, value: JSON.parse(json) as unknown };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : '' };
  }
};

const pathOf = (path: readonly PropertyKey[]): string =>
  path.reduce<string>(
    (out, key) => (typeof key === 'number' ? `${out}[${key}]` : out ? `${out}.${String(key)}` : String(key)),
    '',
  ) || '(root)';

const valueAt = (root: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>(
    (value, key) =>
      value !== null && typeof value === 'object' && Object.hasOwn(value, key)
        ? (value as Record<PropertyKey, unknown>)[key]
        : undefined,
    root,
  );

/**
 * Reads an assistant's answer: the JSON may sit in a ``` fence or between sentences; a bare array is
 * taken as the matchups. Typographic quotes and trailing commas are fixed only when the text does not
 * parse as is, and the result says so. Never throws.
 */
export const parseGuideImport = (raw: string): GuideImportParse => {
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) return { ok: false, error: { kind: 'empty' } };
  if (text.length > MAX_GUIDE_IMPORT_CHARS)
    return { ok: false, error: { kind: 'too-large', max: MAX_GUIDE_IMPORT_CHARS } };
  const span = jsonSpan(text);
  if (span === 'none') return { ok: false, error: { kind: 'no-json' } };
  if (span === 'open') return { ok: false, error: { kind: 'truncated' } };
  const json = text.slice(span.start, span.end);
  let parsed = tryParse(json);
  let repaired = false;
  if (!parsed.ok) {
    const fixed = tryParse(dropTrailingCommas(json.replace(/[“”„]/g, '"')));
    if (!fixed.ok) return { ok: false, error: { kind: 'syntax', ...syntaxPosition(json, parsed.message) } };
    parsed = fixed;
    repaired = true;
  }
  const root = Array.isArray(parsed.value) ? { matchups: parsed.value } : parsed.value;
  const result = GuideImportSchema.safeParse(root);
  if (!result.success) {
    const issues = result.error.issues.slice(0, 5).map((issue) => ({
      path: pathOf(issue.path),
      problem: (valueAt(root, issue.path) === undefined
        ? 'missing'
        : issue.code === 'invalid_type'
          ? 'type'
          : 'range') as SchemaProblem,
    }));
    return { ok: false, error: { kind: 'schema', issues } };
  }
  return { ok: true, value: result.data, repaired };
};

// ── Matching against the deck and the format's archetypes ─────────────────────────────────────────

export type CardIssue =
  /** Neither in the main deck nor in the sideboard. */
  | 'unknown'
  /** In the deck, but on the other side (brought in from the main deck, or out of the sideboard). */
  | 'wrong-zone'
  /** More copies than the deck has on that side. */
  | 'too-many';

export interface ImportCard {
  /** The deck's own spelling when matched, else the name as the assistant wrote it. */
  readonly name: string;
  readonly count: number;
  /** Copies on the side it comes from (sideboard for in, current main deck for out). */
  readonly available: number;
  readonly issue: CardIssue | null;
}

export type OpponentMatch =
  /** The archetype's name or id, spelling aside. */
  | { readonly kind: 'exact'; readonly id: string }
  /** One archetype whose name holds the same words (fewer or more): shown for a check. */
  | { readonly kind: 'close'; readonly id: string }
  | { readonly kind: 'none' };

export interface ImportMatchup {
  /** The opponent as the guide names it. */
  readonly opponent: string;
  readonly match: OpponentMatch;
  readonly in: readonly ImportCard[];
  readonly out: readonly ImportCard[];
  readonly notes: string;
  readonly incoming: number;
  readonly outgoing: number;
  /** A card the deck cannot play this way: the matchup cannot be imported as is. */
  readonly cardErrors: number;
}

export interface GuideImportPreview {
  readonly matchups: readonly ImportMatchup[];
  /** The deck the answer says it was written for, when that is not the selected deck's name. */
  readonly otherDeck: string | null;
}

/** Two-letter colour pairs players write for guild names ("UR Murktide" = "Izzet Murktide"). */
const GUILDS: Readonly<Record<string, string>> = {
  wu: 'azorius',
  ub: 'dimir',
  br: 'rakdos',
  rg: 'gruul',
  gw: 'selesnya',
  wb: 'orzhov',
  ur: 'izzet',
  bg: 'golgari',
  rw: 'boros',
  gu: 'simic',
};
const FILLER = new Set(['deck', 'decks', 'the', 'vs', 'versus', 'archetype', 'matchup', 'mu']);

const nameWords = (name: string): string[] =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('en')
    .replace(/&/g, ' and ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => GUILDS[w] ?? GUILDS[[...w].reverse().join('')] ?? w);

/** The id's slug without its format prefix (`modern-boros-energy` → "boros energy"). */
const idWords = (id: string, format: string): string[] =>
  nameWords(id.startsWith(`${format}-`) ? id.slice(format.length + 1) : id);

/**
 * The format's archetype a guide's opponent name stands for. Only a single candidate counts: two
 * archetypes that both fit leave the choice to the player, never to a guess.
 */
export const matchOpponent = (opponent: string, archetypes: readonly Archetype[]): OpponentMatch => {
  const words = nameWords(opponent);
  if (words.length === 0) return { kind: 'none' };
  const key = words.join(' ');
  const exact = archetypes.filter(
    (a) =>
      a.id === opponent || nameWords(a.name).join(' ') === key || idWords(a.id, a.format).join(' ') === key,
  );
  if (exact.length === 1 && exact[0]) return { kind: 'exact', id: exact[0].id };
  if (exact.length > 1) return { kind: 'none' };
  const set = new Set(words);
  const close = archetypes.filter((a) => {
    const other = nameWords(a.name);
    if (other.length === 0) return false;
    return other.every((w) => set.has(w)) || words.every((w) => other.includes(w));
  });
  return close.length === 1 && close[0] ? { kind: 'close', id: close[0].id } : { kind: 'none' };
};

const findCard = (pool: readonly CardEntry[], name: string): CardEntry | undefined => {
  const keys = new Set(cardFaceKeys(name));
  return pool.find((e) => cardFaceKeys(e.name).some((k) => keys.has(k)));
};

/** One side of a plan matched against the deck: the deck's spelling, copies merged, issues flagged. */
const matchSide = (
  entries: readonly { name: string; count: number }[],
  from: readonly CardEntry[],
  other: readonly CardEntry[],
): ImportCard[] => {
  const merged = new Map<string, { name: string; count: number; available: number; found: boolean }>();
  for (const e of entries) {
    const hit = findCard(from, e.name);
    const name = hit?.name ?? e.name;
    const key = hit ? `=${hit.name}` : `?${cardFaceKeys(e.name)[0] ?? e.name}`;
    const row = merged.get(key) ?? { name, count: 0, available: hit?.count ?? 0, found: Boolean(hit) };
    row.count += e.count;
    merged.set(key, row);
  }
  return [...merged.values()].map((r) => ({
    name: r.name,
    count: r.count,
    available: r.available,
    issue: !r.found
      ? findCard(other, r.name)
        ? 'wrong-zone'
        : 'unknown'
      : r.count > r.available
        ? 'too-many'
        : null,
  }));
};

const total = (cards: readonly { count: number }[]) => cards.reduce((n, c) => n + c.count, 0);

/**
 * Notes as kept: control characters (but line breaks) removed, trimmed. They are shown as text only,
 * never as markup.
 */
const cleanNotes = (notes: string | undefined): string =>
  (notes ?? '')
    .replace(/[^\P{Cc}\n]/gu, '')
    .trim()
    .slice(0, MAX_NOTES);

/**
 * The preview of an import for one deck: every matchup with its cards matched against the deck (in
 * from its sideboard, out of the list it plays now) and its opponent matched among `archetypes`,
 * which the caller restricts to the deck's format.
 */
export const previewGuideImport = (
  value: GuideImport,
  deck: Deck,
  archetypes: readonly Archetype[],
): GuideImportPreview => {
  const main = currentList(deck);
  const pool = archetypes.filter((a) => !isOtherArchetype(a.id));
  const matchups = value.matchups.map((m): ImportMatchup => {
    const incoming = matchSide(m.in, deck.sideboard, main);
    const outgoing = matchSide(m.out, main, deck.sideboard);
    return {
      opponent: m.opponent,
      match: matchOpponent(m.opponent, pool),
      in: incoming,
      out: outgoing,
      notes: cleanNotes(m.notes),
      incoming: total(incoming),
      outgoing: total(outgoing),
      cardErrors: [...incoming, ...outgoing].filter((c) => c.issue).length,
    };
  });
  const named = value.deck?.trim();
  const otherDeck = named && nameWords(named).join(' ') !== nameWords(deck.name).join(' ') ? named : null;
  return { matchups, otherDeck };
};

// ── What the player confirms ──────────────────────────────────────────────────────────────────────

export type ImportRowStatus =
  /** Ready: no guide yet for this matchup. */
  | 'new'
  /** Ready, and it replaces the saved guide (the player opts in). */
  | 'replace'
  /** The saved guide already says the same. */
  | 'same'
  | 'needs-archetype'
  | 'card-errors'
  /** Another row of this import already goes to the same archetype. */
  | 'duplicate';

const planKey = (entries: readonly CardEntry[]) =>
  [...entries]
    .map((e) => `${e.count} ${e.name}`)
    .sort()
    .join('|');
const samePlan = (a: SideboardPlan, b: SideboardPlan) =>
  planKey(a.in) === planKey(b.in) && planKey(a.out) === planKey(b.out);

export const importPlan = (m: ImportMatchup): SideboardPlan => ({
  in: m.in.map(({ name, count }) => ({ name, count })),
  out: m.out.map(({ name, count }) => ({ name, count })),
});

/**
 * Each row's status for the archetype the player settled on (`targets[i]`, '' = none yet), against
 * the deck's saved guides. A row is importable when 'new' or 'replace'.
 */
export const importStatuses = (
  preview: GuideImportPreview,
  targets: readonly string[],
  saved: readonly SideboardGuide[],
): ImportRowStatus[] => {
  const seen = new Set<string>();
  return preview.matchups.map((m, i) => {
    if (m.cardErrors > 0) return 'card-errors';
    const id = targets[i] ?? '';
    if (!id) return 'needs-archetype';
    if (seen.has(id)) return 'duplicate';
    seen.add(id);
    const existing = saved.find((g) => g.opponentArchetypeId === id);
    if (!existing) return 'new';
    return samePlan(existing.plan, importPlan(m)) && existing.notes === m.notes ? 'same' : 'replace';
  });
};

/** The archetype each row starts on: its exact or close match, else none. */
export const initialTargets = (preview: GuideImportPreview): string[] =>
  preview.matchups.map((m) => (m.match.kind === 'none' ? '' : m.match.id));

// ── The prompt ────────────────────────────────────────────────────────────────────────────────────

const listLines = (entries: readonly CardEntry[]) => entries.map((e) => `${e.count} ${e.name}`).join('\n');

/**
 * The prompt for one deck: its exact list (the one it plays now), the archetype names of its format,
 * the output schema and the rules the import checks. Written in English for every assistant; the
 * notes come back in the player's language. Carries nothing but the deck and public archetype names.
 */
export const guideImportPrompt = (
  deck: Deck,
  archetypes: readonly Archetype[],
  notesLanguage: string,
): string => {
  const names = [
    ...new Set(
      archetypes
        .filter((a) => !isOtherArchetype(a.id) && (deck.format === 'other' || a.format === deck.format))
        .map((a) => a.name),
    ),
  ]
    .sort((a, b) => a.localeCompare(b))
    .slice(0, MAX_PROMPT_ARCHETYPES);
  const format = formatDisplayName(deck.format);
  return `You convert a Magic: The Gathering sideboard guide into JSON for the TapLens extension.
I will paste the guide below this prompt (an article, a forum or Discord post, a video transcript or notes), or give you a link to read.

My deck: "${deck.name}" (${format})

Main deck:
${listLines(currentList(deck)) || '(none)'}

Sideboard:
${listLines(deck.sideboard) || '(none)'}

Known ${format} archetypes:
${names.join('\n') || '(none)'}

Rules:
1. One entry per opponent archetype covered by the guide.
2. "opponent": use the name from the known archetypes list when it is the same deck; otherwise the name the guide uses.
3. "in": only cards from my sideboard; "out": only cards from my main deck. Copy card names exactly as listed above.
4. "count" is a whole number, never more copies than my list has. Keep the total in equal to the total out unless the guide says otherwise.
5. If the guide names a card my list does not have, leave it out and say so in "notes".
6. "notes": optional, at most 600 characters, written in ${notesLanguage}: the key advice for the matchup (play/draw differences, threats to watch).
7. Answer with the JSON only: no prose, no Markdown.

Schema:
{"deck":"${deck.name.replace(/"/g, "'")}","matchups":[{"opponent":"Archetype name","in":[{"name":"Card name","count":2}],"out":[{"name":"Card name","count":2}],"notes":"Short advice"}]}

The guide:
`;
};
