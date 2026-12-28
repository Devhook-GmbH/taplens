import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSize, kb, listFiles } from './fs-utils.ts';

/**
 * Size budgets (gzip). Policy, not configuration: raising one is a reviewed decision.
 * Measured 2026-12-08: landing initial JS ≈ 72 KB (React DOM ≈ 64 KB), content script ≈ 95 KB.
 * Extension JS total raised 260 → 268 KB on 2026-12-14 (owner decision): 260.5 KB measured with the
 * pre-migration snapshot guard and saved-decks sync, plus room for the theme/settings work.
 * Extension JS total raised 268 → 276 KB on 2026-12-15 (owner brief for 0.3.0, ADR-0025): 271.9 KB
 * measured (was 263.1 KB) with the client's own deck, the sideboarding capture and the one-card-per-
 * row overlay: in-game content script +4.9 KB, MAIN-world tap +2.2 KB (fetch tap and two allow-list
 * projections), background +1.9 KB. No new dependency; the in-game bundles still carry no Zod beyond
 * the bridge validator.
 * Extension JS total raised 276 → 278 KB on 2026-12-15 (owner decision, ADR-0028): 276.1 KB measured
 * (was 275.6 KB) with the opponent's revealed cards (MAIN-world tap +94 B, in-game script +379 B:
 * tracker, overlay mark, five dictionaries) and approximate draw odds. No new dependency.
 * Extension JS total raised 278 → 282 KB on 2026-12-16 (owner brief, ADR-0031): measured locally
 * 279.2 KB Chrome / 279.4 KB Firefox (was 277.5 / 277.7 KB) with the parser hardening — reconnect
 * replays and their guard, public zones read from full states, the running score as a fallback for
 * missed outcomes, face-aware own-card matching and Commander's command zone: in-game content script
 * +1.0 KB (now 109.0 KB of its 110 KB per-file cap), MAIN-world tap +0.6 KB. No new dependency.
 * Extension JS raised on 2026-12-16 (owner brief "update budgets if needed", ADR-0032): total 282 →
 * 285 KB, per file 110 → 112 KB. Measured by `pnpm quality` 281.6 KB Firefox (was 280.4 KB): the
 * in-game content script is 110.3 KB (112 857 B, was 111 614 B) with this match's swaps and the
 * always-on plan between games, earlier-game tags on cards seen, the ◆ caption and their strings in
 * five dictionaries, plus the reveal attribution fix. No new dependency.
 * Extension JS total raised 285 → 289 KB on 2026-12-16 (owner brief "check bundle budgets", ADR-0036):
 * measured by `pnpm quality` 287.7 KB Firefox / 287.5 KB Chrome (was 283.0 / 282.8 KB) with the
 * format-first Sideboard view: dashboard +1.7 KB (matchup table, card picker), shared chunk +1.1 KB
 * (21 strings in five dictionaries, matchup plans), the on-demand PDF writer +1.25 KB (columns,
 * tables, header with the vector mark, footer), +0.9 KB from a chunk re-split. In-game content script
 * +59 B (plan asked again on return to the tab), per-file cap unchanged. No new dependency.
 * Extension JS total raised 289 → 297 KB on 2026-12-16 (owner brief "check bundle budgets", ADR-0037):
 * measured by `pnpm quality` 294.6 KB Firefox / 294.3 KB Chrome (was 287.7 / 287.5 KB) with the
 * Decks page (format pills, search, deck cards, detail with win-rate trend, matchups, decklist and
 * actions) and the publisher's vector mark: dashboard +3.8 KB; the shared chunk +1.4 KB (strings in
 * five dictionaries); the PDF writer +0.7 KB (SVG path marks, footer credit, link annotation); the
 * background +0.4 KB and the consent chunk +0.4 KB (build id, live sideboarding); in-game content
 * script +0.3 KB (114 208 B: swaps reported at once, overlay opening for the plan), ~0.5 KB under
 * its per-file cap. No new dependency.
 * Extension JS per-file cap raised 112 → 113 KB on 2026-12-16 (ADR-0040, flagged to the owner for
 * review): the in-game content script is 114 685 B by `pnpm quality` (was 114 172 B, 3 B under the old
 * cap) with the overlay opening at every sideboarding, the "pick the archetype" line between games and
 * the post-match archetype picker (strings in five dictionaries, kept short; the picker reuses an
 * existing label and one shared select). It holds no env value, so CI measures the same. Total
 * unchanged (294.8 KB Chrome / 295.0 KB Firefox of 297 KB). No new dependency.
 * Extension JS total raised 297 → 301 KB on 2026-12-16 (owner decision, ADR-0041): measured by
 * `pnpm quality` 299.6 KB Chrome / 299.7 KB Firefox (was 294.8 / 295.0 KB) with the dashboard's share
 * card, play/draw split, match notes and smart deck import: the share-card renderer is a new on-demand
 * chunk (+1.6 KB, canvas only, no library); shared chunk +1.2 KB (strings in five dictionaries, the
 * import dialog's detection line and format pills); dashboard +1.2 KB (note editor, play/draw card,
 * share panel); the decklist parser (Arena "About"/"Name", Moxfield/MTGGoldfish headers, titles) +0.4 KB
 * in the pages' stats chunk and +0.35 KB in the background with the format analysis. Eight strings
 * were cut before raising (−0.5 KB). In-game content script unchanged. No new dependency.
 * Extension JS total raised 301 → 303 KB on 2026-12-17 (owner decision: both features land together,
 * ADR-0045/0046/0047): measured by `pnpm quality` 302.3 KB Chrome / 302.5 KB Firefox (was 299.9 /
 * 300.1 KB at 0.4.0) with user-named opponent decks, the Duel Commander deck named by its commander
 * (+2.1 KB: in-game script, background, shared strings in five dictionaries) and the latest-plan /
 * sideboarding diagnostics (+0.3 KB). No easy dead weight to trim first. In-game content script
 * 115 550 B, under its unchanged 113 KB per-file cap. No new dependency.
 * Extension JS total raised 303 → 304 KB on 2026-12-17 (owner decision, ADR-0050): a build with CI's
 * values measures 310 293 B Firefox, 21 B over 303 KB, after the live-metagame fixes (ADR-0048/0049:
 * first-card estimates, every format in one run, dead-run retry, keep-alive; ~+0.2 KB background) and
 * the sideboarding answer paired with the open prompt plus per-game diagnostics (in-game script +54 B,
 * 115 665 B of its unchanged 113 KB per-file cap). The only trim left was dropping the
 * submit/decline distinction from the diagnostics the next real Bo3 needs. No new dependency.
 * Extension JS per-file cap raised 113 → 114 KB on 2026-12-18 (owner decision, ADR-0053): the in-game
 * script measures 115 825 B (113 B over 113 KB) with the game number taken from the client and the
 * sideboarding answer read from the client's main socket (+~150 B, after trimming). No new dependency.
 * Extension JS total raised 304 → 308 KB on 2026-12-18 (owner decision): merging main into the audit
 * branch (support page, Firefox origins, bug-report reference) gives a build with CI's values of
 * 311 351 B Chrome, 55 B over 304 KB. The extra 3 KB is reserved on purpose for the live metagame
 * from rated and casual play and the "Other…" custom archetype, landing in the same push. No new
 * dependency.
 * Extension JS total raised 308 → 315 KB and per-file cap 114 → 115 KB on 2026-12-19 (owner decision,
 * ADR-0058, deck deep dive). Measured by this
 * gate 313.8 KB Chrome / 313.6 KB Firefox (main: 307.2 / 307.0 KB). Where the +6.6 KB goes: the
 * dashboard's deep dive (card table, matchups, play/draw and mulligan rows, Wilson/Newcombe stats) and
 * its strings in five dictionaries (≈ 30 keys each); the in-game script +0.65 KB (116 766 B, 30 B over
 * 114 KB) for the opening-hand / mulligan capture. Trimmed first: legacy play/draw tile and archetype
 * bars removed from the deck view (and their strings), capture state cut to two fields reusing the
 * tracker's helpers, the deep dive built only from utilities the sheet already had (dashboard CSS back
 * to 9 212 B, under its unchanged 9 KB cap). Lazy per-language dictionaries would not help here: this
 * gate sums every shipped file, and the five dictionaries are already shipped once (pages' chunk).
 * 1.2 KB of the total is headroom for CI's env values. No new dependency.
 * Extension JS total raised 315 → 317 KB on 2026-12-20 (owner decision): dashboard header
 * actions, "Share TapLens" (share sheet or clipboard) and "Report a bug" (the popup's report, now one
 * shared component). Measured locally 315.7 KB Chrome / 315.5 KB Firefox (main: 314.2 / 314.0 KB):
 * +1.5 KB, mostly 4 strings in five dictionaries and the share fallback; the report itself moved, it
 * did not grow. Headroom for CI's env values kept at ~1.3 KB. No new dependency.
 * Extension JS total raised 317 → 321 KB and per-file cap 115 → 117 KB on 2026-12-22 (owner
 * decision, ADR-0060): one match, one record (saved only by the tab that plays it, drafts of the match
 * in progress, re-attachment to open tabs after an update, practice matches against bots out of the
 * stats). Measured locally 319.6 KB Chrome (main: 315.7 KB): +3.9 KB, of which content-scripts/
 * endstep.js +1.4 KB (115.8 KB) and the background +1.4 KB. No new dependency.
 * Extension JS total raised 321 → 324 KB on 2026-12-22 (owner decision, ADR-0062): ranked filter,
 * land odds in the overlay, win rate by lands in the opening hand, deck management (merge, format,
 * bulk assign), five languages each. Measured locally 323.5 KB Chrome / 322.9 KB Firefox (main:
 * 320.3 KB). The per-file cap stays 117 KB: content-scripts/endstep.js is 116.8 KB. No new dependency.
 * Extension JS total raised 324 → 334 KB and per-file cap 117 → 119 KB on 2026-12-22 (confirmed by
 * the owner on 2026-12-22, ADR-0063): history import, head-to-head, rating over time and the device-only plumbing
 * (opponent fingerprints, match ids, sync stripping), five languages each. Measured locally 333.0 KB
 * Chrome / 332.4 KB Firefox (main: 323.5 KB); endstep.js 118.8 KB, background +3.4 KB, the tap +1.4 KB.
 * No new dependency.
 * Extension JS total raised 334 → 335 KB on 2026-12-26 (confirmed by the owner on 2026-12-26, ADR-0064):
 * measured locally 334.4 KB Chrome / 333.7 KB Firefox (was 333.0 / 332.4 KB) with singular count
 * strings in five languages and the plural helper (+0.6 KB), and the Sideboard view's two tabs with
 * the opponent deck names grouped by format (+0.75 KB). The tabs reuse the deep dive's classes, so the
 * dashboard sheet stays under its 9 KB cap (9 214 B). Per-file cap unchanged. No new dependency.
 * Extension JS total raised 335 → 350 KB on 2026-12-28 (owner decision, ADR-0066): AI-assisted
 * sideboard guide import. Measured locally 346.0 KB Chrome / 345.3 KB Firefox (main: 334.5 / 333.9 KB):
 * +11.5 KB, of which the pages' shared chunk +5.4 KB (≈ 58 strings in five dictionaries: stepper,
 * errors with their remedy, preview statuses), the dashboard +3.1 KB (import panel, format/deck picker
 * now shared with the Guides tab), the pages' stats chunk ≈ +2.6 KB (prompt builder, pasted-JSON
 * parser and its Zod schema, card and archetype matching) and the background +0.4 KB (`guide:import`
 * re-check, one-transaction save). Three redundant strings were merged first; the CSS is unchanged
 * (existing classes only, dashboard sheet 9 202 B). ~4 KB headroom kept for CI's env values. Per-file
 * cap unchanged. No new dependency.
 * Extension CSS raised on 2026-12-15 (owner decision): total 16 → 18 KB, per file 8 → 9 KB. Measured
 * 15.9 KB (two sheets of ~8.1 KB) with three themes; the overlay sheet now scans only its own sources
 * (≈ 5.9 KB), and the headroom keeps the dashboard sheet free to grow with the Settings view.
 */
export interface FileBudget {
  readonly label: string;
  /** Directory relative to the repo root. */
  readonly root: string;
  readonly include: RegExp;
  /** Max gzip size of any single matching file. */
  readonly maxFile: number;
  /** Max gzip size of all matching files together. */
  readonly maxTotal: number;
}

const KB = 1024;
const extension = (target: 'chrome-mv3' | 'firefox-mv3'): FileBudget[] => [
  {
    label: `extension ${target} JS`,
    root: `apps/extension/.output/${target}`,
    include: /\.js$/,
    maxFile: 119 * KB,
    maxTotal: 350 * KB,
  },
  {
    label: `extension ${target} CSS`,
    root: `apps/extension/.output/${target}`,
    include: /\.css$/,
    maxFile: 9 * KB,
    maxTotal: 18 * KB,
  },
];

export const FILE_BUDGETS: readonly FileBudget[] = [
  {
    label: 'web JS chunks',
    root: 'apps/web/dist/_astro',
    include: /\.js$/,
    maxFile: 70 * KB,
    maxTotal: 130 * KB,
  },
  { label: 'web CSS', root: 'apps/web/dist/_astro', include: /\.css$/, maxFile: 20 * KB, maxTotal: 20 * KB },
  ...extension('chrome-mv3'),
  ...extension('firefox-mv3'),
];

/** JavaScript a public landing page needs before it is interactive (all islands + entry scripts). */
export const LANDING_INITIAL_JS_BUDGET = 90 * KB;

export interface BudgetResult {
  readonly problems: string[];
  readonly lines: string[];
}

export const checkFileBudgets = (
  repoRoot: string,
  budgets: readonly FileBudget[] = FILE_BUDGETS,
): BudgetResult => {
  const problems: string[] = [];
  const lines: string[] = [];
  for (const budget of budgets) {
    const dir = path.join(repoRoot, budget.root);
    let files: string[];
    try {
      files = listFiles(dir).filter((f) => budget.include.test(f));
    } catch {
      problems.push(`${budget.label}: build output missing (${budget.root})`);
      continue;
    }
    if (files.length === 0) {
      problems.push(`${budget.label}: no files matched in ${budget.root}`);
      continue;
    }
    let total = 0;
    for (const file of files) {
      const size = gzipSize(readFileSync(path.join(dir, file)));
      total += size;
      if (size > budget.maxFile)
        problems.push(`${budget.label}: ${file} is ${kb(size)} (max ${kb(budget.maxFile)})`);
    }
    if (total > budget.maxTotal)
      problems.push(`${budget.label}: total ${kb(total)} (max ${kb(budget.maxTotal)})`);
    lines.push(`${budget.label}: ${files.length} files, ${kb(total)} / ${kb(budget.maxTotal)}`);
  }
  return { problems, lines };
};

/** `/_astro/*.js` URLs a page loads: module scripts plus island component and renderer URLs. */
export const initialScripts = (html: string): string[] => {
  const urls = new Set<string>();
  for (const [, url] of html.matchAll(/(?:src|component-url|renderer-url)="(\/_astro\/[^"]+\.js)"/g)) {
    if (url) urls.add(url);
  }
  return [...urls].sort();
};

export const checkLandingWeight = (
  distDir: string,
  pages: readonly string[],
  budget = LANDING_INITIAL_JS_BUDGET,
): BudgetResult => {
  const problems: string[] = [];
  const lines: string[] = [];
  for (const page of pages) {
    const html = readFileSync(path.join(distDir, page), 'utf8');
    const total = initialScripts(html).reduce(
      (sum, url) => sum + gzipSize(readFileSync(path.join(distDir, url.slice(1)))),
      0,
    );
    lines.push(`${page}: initial JS ${kb(total)} / ${kb(budget)}`);
    if (total > budget) problems.push(`${page}: initial JS ${kb(total)} (max ${kb(budget)})`);
  }
  return { problems, lines };
};
