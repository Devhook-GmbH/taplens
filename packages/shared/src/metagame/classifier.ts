import type {
  ArchetypeEstimate,
  ArchetypeEstimator,
  EstimateOptions,
} from '../domain/archetype-estimator.ts';
import type { FormatName } from '../schemas/formats.ts';
import { cardKey } from './card-key.ts';
import type { CatalogueArchetype, MetagameCatalogue } from './catalogue.ts';
import { isLegalIn, LEGALITY_BITS, type LegalityFormat } from './legality.ts';

/**
 * Weighted Bayesian archetype classifier (ADR-0019): multinomial naive Bayes whose per-archetype card
 * distributions come from TF-IDF-weighted signatures.
 *
 *   idf(c)      = ln(1 + |A| / df(c))                    rare across archetypes ⇒ more telling
 *   θ(c | a)    = (w(a,c)·idf(c) + α) / (Σ w·idf + α·|V|)  smoothed, sums to 1 over the vocabulary V
 *   θ(c | ∅)    = 1 / |V|                                 an "unknown archetype" class
 *   log P(a|S) ∝ log π(a) + Σ_{c ∈ S ∩ V} log θ(c | a)     π = metagame share (uniform if absent)
 *
 * Only distinct cards seen count (presence, not copies); cards outside every signature carry no
 * evidence. A basic land counts only where a signature lists it (the client's live lists do, at a
 * low weight: colours rank a format's decks from the first land, ADR-0048; curated ones do not). Hard evidence first: across several formats, an archetype of a format in which a card
 * seen is not legal (catalogue legality table) is impossible and never scored. Without a known format, the candidates are the
 * formats card legality still allows (`options.formats`), never every format at once when it can be
 * avoided. Posteriors are normalised over every archetype of the scope plus the unknown class, so a
 * single shared staple yields a modest confidence and contradictory evidence pulls everything down.
 * Commander formats (ADR-0046): when the opponent's commander(s) are known (`options.commanders`) and
 * the scope names archetypes by commander, only the archetypes with those commanders are candidates
 * (no unknown class: the deck is one of them); a commander no archetype has yields no estimate.
 * Indexes are built once per catalogue; one estimate is O(cards seen + postings): microseconds.
 * Dependency-free (no Zod): it runs in the in-game bundle.
 */

const SMOOTHING = 0.01;
/** Prior mass of the "unknown archetype" class. */
const UNKNOWN_PRIOR = 0.2;

interface Indexed {
  readonly id: string;
  readonly name: string;
  readonly format: FormatName;
  readonly logPrior: number;
  /** log θ of a vocabulary card absent from this archetype's signature. */
  readonly logDefault: number;
}

interface ScopeIndex {
  readonly archetypes: readonly Indexed[];
  /** card key → [archetype position, log θ(c|a) − logDefault(a), display name]. */
  readonly postings: ReadonlyMap<string, ReadonlyArray<readonly [number, number]>>;
  readonly logUnknown: number;
  readonly logUnknownPrior: number;
  /** Per archetype position, the card keys of its commander(s); empty when the scope names none. */
  readonly commanders: ReadonlyArray<ReadonlySet<string> | undefined>;
}

const buildScope = (entries: ReadonlyArray<readonly [FormatName, CatalogueArchetype]>): ScopeIndex => {
  const df = new Map<string, number>();
  for (const [, a] of entries)
    for (const key of new Set(a.signature.map((c) => cardKey(c.name)))) df.set(key, (df.get(key) ?? 0) + 1);
  const vocabulary = Math.max(df.size, 1);
  const n = entries.length;
  const shares = entries.map(([, a]) => a.share);
  const known = shares.every((s) => s !== undefined && s > 0);
  const shareTotal = known ? shares.reduce<number>((t, s) => t + (s ?? 0), 0) : n;

  const postings = new Map<string, Array<readonly [number, number]>>();
  const archetypes = entries.map(([format, a], position): Indexed => {
    const weights = new Map<string, number>();
    for (const c of a.signature) {
      const key = cardKey(c.name);
      const docFreq = df.get(key);
      if (docFreq === undefined) continue;
      weights.set(key, Math.max(weights.get(key) ?? 0, c.weight * Math.log(1 + n / docFreq)));
    }
    const mass = [...weights.values()].reduce((t, w) => t + w, 0) + SMOOTHING * vocabulary;
    const logDefault = Math.log(SMOOTHING / mass);
    for (const [key, w] of weights) {
      const list = postings.get(key) ?? [];
      list.push([position, Math.log((w + SMOOTHING) / mass) - logDefault]);
      postings.set(key, list);
    }
    const share = known ? (a.share ?? 0) / shareTotal : 1 / n;
    return {
      id: a.id,
      name: a.name,
      format,
      logPrior: Math.log((1 - UNKNOWN_PRIOR) * share),
      logDefault,
    };
  });
  return {
    archetypes,
    postings,
    logUnknown: Math.log(1 / vocabulary),
    logUnknownPrior: Math.log(UNKNOWN_PRIOR),
    commanders: entries.some(([, a]) => a.commanders)
      ? entries.map(([, a]) => (a.commanders ? new Set(a.commanders.map(cardKey)) : undefined))
      : [],
  };
};

/**
 * Positions of the archetypes whose commanders are exactly `known` — else those that have them all
 * (a partner not seen yet) — or null when the scope names no archetype by commander.
 */
const byCommanders = (scope: ScopeIndex, known: readonly string[]): Set<number> | null => {
  if (known.length === 0 || scope.commanders.length === 0) return null;
  const all = new Set<number>();
  const exact = new Set<number>();
  scope.commanders.forEach((set, position) => {
    if (!set || !known.every((k) => set.has(k))) return;
    all.add(position);
    if (set.size === known.length) exact.add(position);
  });
  return exact.size > 0 ? exact : all;
};

export interface ClassifiedEstimate extends ArchetypeEstimate {
  readonly format: FormatName;
}

const isLegalityFormat = (format: FormatName): format is LegalityFormat => format in LEGALITY_BITS;

export class MetagameClassifier implements ArchetypeEstimator {
  private readonly scopes = new Map<string, ScopeIndex>();
  private readonly byFormat = new Map<FormatName, Array<readonly [FormatName, CatalogueArchetype]>>();
  private readonly legality: ReadonlyMap<string, number>;

  constructor(catalogue: Pick<MetagameCatalogue, 'formats'> & Partial<Pick<MetagameCatalogue, 'legality'>>) {
    const all: Array<readonly [FormatName, CatalogueArchetype]> = [];
    for (const [format, list] of Object.entries(catalogue.formats) as Array<
      [FormatName, CatalogueArchetype[] | undefined]
    >) {
      if (!list || list.length === 0) continue;
      const entries = list.map((a) => [format, a] as const);
      this.byFormat.set(format, entries);
      this.scopes.set(format, buildScope(entries));
      all.push(...entries);
    }
    if (all.length > 0) this.scopes.set('all', buildScope(all));
    this.legality = new Map(
      Object.entries(catalogue.legality ?? {}).map(([name, mask]) => [cardKey(name), mask]),
    );
  }

  /** The scope of several formats (built once, cached); unknown formats are skipped. */
  private scopeOf(options: EstimateOptions): ScopeIndex | undefined {
    if (options.format !== undefined) return this.scopes.get(options.format) ?? this.scopes.get('all');
    const formats = [...new Set(options.formats ?? [])].filter((f) => this.byFormat.has(f)).sort();
    if (formats.length === 0) return this.scopes.get('all');
    const key = formats.join(',');
    let scope = this.scopes.get(key);
    if (!scope) {
      scope = buildScope(formats.flatMap((f) => this.byFormat.get(f) ?? []));
      this.scopes.set(key, scope);
    }
    return scope;
  }

  /** Formats in which one of the cards seen is not legal (unknown cards prove nothing). */
  private impossibleFormats(seenCards: readonly string[]): Set<FormatName> {
    const impossible = new Set<FormatName>();
    for (const card of seenCards) {
      const mask = this.legality.get(cardKey(card));
      if (mask === undefined) continue;
      for (const format of this.byFormat.keys())
        if (isLegalityFormat(format) && !isLegalIn(mask, format)) impossible.add(format);
    }
    return impossible;
  }

  /** Formats the catalogue covers. */
  get formats(): FormatName[] {
    return [...this.scopes.keys()].filter((k): k is FormatName => k !== 'all');
  }

  /**
   * Ranked archetypes for the cards seen. A known format restricts the candidates to that format;
   * an unknown one (or 'other') searches every format. Only archetypes with at least one signature
   * card among the cards seen are returned.
   */
  estimate(seenCards: readonly string[], limit = 3, options: EstimateOptions = {}): ClassifiedEstimate[] {
    const scope = this.scopeOf(options);
    const known = [...new Set((options.commanders ?? []).map(cardKey))];
    const pinned = scope ? byCommanders(scope, known) : null;
    const seen = pinned ? [...seenCards, ...(options.commanders ?? [])] : seenCards;
    if (!scope || seen.length === 0 || pinned?.size === 0) return [];
    // Legality decides between formats; within an established format it would only blank the estimate
    // (casual rooms allow banned cards).
    const impossible = options.format !== undefined ? new Set<FormatName>() : this.impossibleFormats(seen);

    const names = new Map<string, string>();
    for (const card of seen) {
      const key = cardKey(card);
      if (scope.postings.has(key) && !names.has(key)) names.set(key, card.trim());
    }
    if (names.size === 0) return [];

    const evidence = names.size;
    const scores = scope.archetypes.map((a, position) =>
      impossible.has(a.format) || (pinned && !pinned.has(position))
        ? Number.NEGATIVE_INFINITY
        : a.logPrior + evidence * a.logDefault,
    );
    const matched: string[][] = scope.archetypes.map(() => []);
    for (const [key, display] of names) {
      for (const [position, delta] of scope.postings.get(key) ?? []) {
        scores[position] = (scores[position] ?? 0) + delta;
        matched[position]?.push(display);
      }
    }
    const unknown = pinned ? Number.NEGATIVE_INFINITY : scope.logUnknownPrior + evidence * scope.logUnknown;
    const max = Math.max(unknown, ...scores);
    if (max === Number.NEGATIVE_INFINITY) return [];
    const total = scores.reduce((t, s) => t + Math.exp(s - max), Math.exp(unknown - max));

    const results: ClassifiedEstimate[] = [];
    scope.archetypes.forEach((a, position) => {
      const cards = matched[position] ?? [];
      const score = scores[position] ?? Number.NEGATIVE_INFINITY;
      if (cards.length === 0 || score === Number.NEGATIVE_INFINITY) return;
      results.push({
        archetypeId: a.id,
        name: a.name,
        format: a.format,
        confidence: Math.exp(score - max) / total,
        matchedCards: cards,
      });
    });
    return results
      .sort((x, y) => y.confidence - x.confidence || x.name.localeCompare(y.name))
      .slice(0, Math.max(0, limit));
  }

  /** Format of the most likely archetype among `candidates` (format-detection tie-break), or null. */
  bestFormat(
    seenCards: readonly string[],
    candidates: readonly FormatName[],
    minConfidence = 0.5,
  ): FormatName | null {
    let best: ClassifiedEstimate | undefined;
    for (const format of candidates) {
      const [top] = this.estimate(seenCards, 1, { format });
      if (top && top.confidence >= minConfidence && (!best || top.confidence > best.confidence)) best = top;
    }
    return best?.format ?? null;
  }
}
