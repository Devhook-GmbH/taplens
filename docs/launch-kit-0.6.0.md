# TapLens 0.6.0 — launch kit (local draft, not for commit)

Ready-to-paste copy per channel. Nothing here has been posted. All facts match the live landing
(`taplens.it/llms-full.txt`) and release PR #8 (0.6.0) as of 2026-12-18.

**Before posting anywhere**

- Post only after 0.6.0 is **live** on the Chrome Web Store (release PR #8 merged + CWS approval).
- Firefox is **not** on addons.mozilla.org yet: every post below says "Chrome, Edge, Brave; Firefox
  coming soon". When AMO approves, swap in the `[FIREFOX LIVE]` variants and the AMO link.
- `/support` is 404 on the live site until PR #6 deploys: don't link it before then.
- Keep "Endstep" only in compatibility phrasing ("compatible with endstep.cc") and keep the
  non-affiliation line. Never imply endorsement.
- Read each subreddit's / server's self-promotion rules first; when in doubt, ask the mods before
  posting (template at the end). Always disclose that you are the developer.
- No invented numbers (users, matches, ratings). Add real ones only if you have them.

Links to use:

- Site: https://taplens.it (localized: /it /de /es /fr)
- Chrome Web Store: https://chromewebstore.google.com/detail/celffhmanbgdobgkogkcfnnbeclgoibp
- Privacy policy: https://taplens.it/privacy
- `[FIREFOX LIVE]` AMO: https://addons.mozilla.org/firefox/addon/<slug-chosen-at-listing>/

---

## 1. Show HN (Hacker News)

**Title** (≤ 80 chars):

```text
Show HN: TapLens – local-first match tracker for Magic played in the browser
```

Alternative: `Show HN: A browser extension that tracks your Magic games without leaving your device`

**URL field:** https://taplens.it

**Text** (HN renders plain text; keep the blank lines):

```text
Hi HN, I built TapLens, a free browser extension (Manifest V3, Chrome/Edge/Brave; Firefox is in review prep) that tracks Magic: The Gathering matches played on endstep.cc, a web client for playing Magic online. It is an independent project, not affiliated with Endstep or Wizards of the Coast.

What it does: it logs matches and games by itself (play/draw, result, game number), shows an in-game overlay with exact draw odds for your deck, the opponent's cards seen so far and their likely archetype, and remembers how you actually sided in each matchup so it can show you that plan between games. A dashboard has history, win rates per deck/archetype/play-vs-draw, and a two-page PDF (decklist + sideboard guide).

Some engineering choices that might interest people here:

- Local-first. History, decks and guides live in IndexedDB on your machine. There is no account. The PDF is generated on-device.
- Read-only observation. A main-world content script observes the game client's WebSocket and passes messages through a strict allow-list before anything is parsed. It never sends anything to the game and never plays for you. Messages are validated with Zod at every boundary.
- The detector never guesses: if the client's structure changes and a message doesn't match the contract, tracking goes passive instead of recording something wrong. A daily canary checks the public structure of the client so I hear about changes before users do.
- Draw odds are plain hypergeometric math, computed in log-space, on your list minus the cards already seen.
- Archetype estimation runs on-device against the public metagame of the client (read at most hourly, only for formats that changed), plus an offline seed catalogue.
- Telemetry is opt-in, off by default, and limited by a strict schema: cards sided in/out, archetypes, format, game number, play/draw, result, ISO week. No user ids, usernames, IPs or timestamps finer than a week. Rows are deleted after 12 months. On Firefox it also requires the browser's own data-collection permission.
- The landing page has no cookies, no analytics and no third-party requests.

Hard parts were mostly Bo3 edge cases: reconnects, a game 1 conceded at the mulligan, sideboarding answers arriving on a different socket than you'd expect, spectator mode (watched matches are shown but never recorded).

It's free and closed-source (no ads, no paid plan). Feedback welcome, especially from people who've built tooling on top of a third-party web client: how do you stay robust to a UI/protocol you don't control?
```

**Prepared answers for likely comments**

- *Is it open source?* — No. It's free, proprietary. The Firefox build ships a full source archive
  to Mozilla's reviewers so they can rebuild it byte-for-byte, but the repo isn't public.
- *Is this allowed / does it automate play?* — It only reads what your own client already receives
  and shows it back to you; it never sends input to the game. Not affiliated with Endstep; happy to
  adjust anything the client's operators ask for.
- *Why not Arena/MTGO?* — Different client, different protocol; endstep.cc is what I play on.
- *What do you collect?* — Nothing unless you opt in; the schema is above and in the privacy policy.
- *Firefox?* — The package passes Mozilla's linter and rebuilds byte-identical from source; the AMO
  listing is the next step.

---

## 2. Reddit

General rules for all posts: disclose you're the dev in the first lines, put the link once near
the end, reply to comments for the first few hours, don't cross-post the same text within a day.
Flair: usually "Tool"/"Resource"/"Discussion": check each sub.

### 2.1 r/Pauper

**Title:** `I made a free tracker for Pauper on endstep.cc: it remembers how you side in each matchup`

```markdown
Hi all, dev here (disclosure: I built this, it's free, no account, no ads).

I play a lot of Pauper on endstep.cc and kept forgetting what I'd brought in last time against Faeries or Jund Wildfire, so I built **TapLens**, a browser extension that:

- **logs every match and game by itself:** play/draw, result, game number, Bo3 included
- **remembers your real sideboarding per matchup** (your deck × their archetype) and shows it between games, next to your own notes
- shows **exact draw odds** for your list during the game (hypergeometric, minus the cards you've already seen)
- shows the **opponent's cards seen and their likely archetype**, matched against the live metagame
- gives you win rates per deck, per opposing archetype and **on the play vs on the draw**
- exports a two-page PDF: decklist + sideboard guide, ready to print for paper events

Everything stays in your browser; anonymous stats are off unless you turn them on.

Chrome / Edge / Brave for now, Firefox coming soon. Compatible with endstep.cc, not affiliated with Endstep or WotC.

Link: https://taplens.it

What would actually help your Pauper prep? I'm especially curious which matchups you'd want split by play/draw.
```

### 2.2 r/MagicTCG

Check the sub's current rules first: self-promotion is often limited to specific threads/days or
needs mod approval. If so, use the mod-mail template at the end.

**Title:** `Free, local-first match tracker for Magic played on endstep.cc (Bo3 sideboarding, draw odds, win rates)`

```markdown
Disclosure: I'm the developer. It's free, no account, no ads.

If you play on endstep.cc, **TapLens** is a browser extension that keeps the notes for you:

- matches and games logged automatically (play/draw, result, Bo3)
- an in-game overlay with exact draw odds, the opponent's cards seen and their likely archetype; it collapses to a single icon
- sideboard memory: what you actually brought in/out in each matchup, shown between games
- dashboard: history, win rate per deck / archetype / play vs draw, match notes, PDF decklist + guide

Your data stays on your device. Anonymous sideboard stats are opt-in and contain only cards, archetypes and results, never usernames or IPs.

Works on Chrome, Edge and Brave; Firefox is coming. Five languages (EN/IT/DE/FR/ES).
Compatible with endstep.cc, not affiliated with Endstep or Wizards of the Coast.

https://taplens.it — feedback and bug reports very welcome.
```

### 2.3 r/Premodern

**Title:** `Tracking Premodern on endstep.cc: free extension that logs games and your sideboard plans`

```markdown
Dev here (I built it; free, no account).

Premodern is one of the formats TapLens recognises out of the box: it logs your endstep.cc matches, guesses the opponent's archetype from the cards they show, and remembers how you sided in each matchup so the plan is there between games 1 and 2.

Also: exact draw odds for your list, win rate on the play vs on the draw, and a printable two-page PDF (decklist + sideboard guide) if you take the deck to a paper event.

Data stays in your browser. Chrome/Edge/Brave, Firefox coming soon. Not affiliated with Endstep or WotC.

https://taplens.it

If your favourite Premodern archetype gets misnamed, tell me which one and I'll fix the catalogue.
```

### 2.4 r/PioneerMTG

**Title:** `Pioneer on endstep.cc: free tracker that now reads the live Pioneer metagame (rated + casual)`

```markdown
Disclosure: I'm the dev. Free, no account, no ads.

New in TapLens 0.6.0: opponent archetypes for **Pioneer** (and Standard) are recognised from the live endstep.cc metagame, rated and casual play included, so the estimate uses the same deck names you see in the client.

The rest:
- automatic match/game logging, Bo3 included
- exact draw odds for your list in the overlay
- sideboard memory per matchup, shown between games
- win rates per deck, archetype and play/draw; match notes; PDF decklist + guide

Your data stays on your device; anonymous stats only if you opt in.
Chrome/Edge/Brave; Firefox soon. Compatible with endstep.cc, not affiliated with Endstep or WotC.

https://taplens.it
```

### 2.5 r/spikes

r/spikes is discussion-first and strict about low-effort promotion. Lead with the method, not the
product, and ask mods first if unsure. Post as a discussion with the tool as context:

**Title:** `How do you track sideboard plans across a Bo3? (I built a tool for it; looking for feedback on the method)`

```markdown
Disclosure up front: I'm the developer of a free extension for endstep.cc (TapLens). Posting for feedback on the approach, not to farm installs.

The problem I wanted to solve: in a Bo3 I'd forget what I actually brought in last time against a given archetype, and my "guide" drifted from what I really did. So the tool:

1. records the real sideboarding the client applies between games (not what I planned),
2. keys it by my deck × format × the opponent's archetype,
3. shows the latest real plan between games, next to my written guide and notes,
4. splits win rate on the play vs on the draw per matchup, so post-board plans can differ by play/draw.

Draw odds are exact hypergeometric on my list minus cards already seen, not heuristics.

Questions for the sub:
- Do you keep separate on-the-play/on-the-draw plans, and how granular?
- How many games before you'd trust a matchup win rate split by play/draw?
- What else do you log during testing that a tracker should capture?

(Link if you want to try it: https://taplens.it. Data stays on your device, stats are opt-in. Not affiliated with Endstep or WotC.)
```

---

## 3. Product Hunt / Peerlist / AlternativeTo

**Name:** TapLens

**Tagline** (PH ≤ 60 chars):

- `Local-first Magic match tracker for the browser` (47)
- alt: `Your Magic games, tracked — and your data stays yours` (52)

**Short description** (PH ≤ 260 chars):

```text
TapLens is a free browser extension that tracks your Magic: The Gathering matches on endstep.cc: exact draw odds, the opponent's cards and archetype, and the sideboard plan you really used in each matchup. No account; your data stays on your device.
```

**Key differentiators** (bullets for the gallery / "What's different"):

- Local-first: history, decks and guides in your browser; no account needed
- Bo3 sideboard memory learnt from what you actually did, per matchup
- Exact (hypergeometric) draw odds on your list, live in game
- On the play vs on the draw win rates, per deck and archetype
- Overlay that collapses to a single icon; five languages
- Anonymous stats strictly opt-in; no cookies or analytics on the site

**Maker's first comment (PH / Peerlist):**

```text
Hi! I play Magic on endstep.cc and wanted a tracker that respects two things: my attention in game (the overlay shrinks to one icon) and my data (it never leaves the device unless I opt in to anonymous sideboard stats). 0.6.0 adds live Pioneer/Standard metagame recognition, custom opponent names in-game and fuller backups. It's free. TapLens is compatible with endstep.cc and not affiliated with Endstep or Wizards of the Coast. I'd love feedback on what you'd want tracked next.
```

**Topics / tags:** Browser Extensions, Games, Productivity, Privacy, Chrome Extensions
(`[FIREFOX LIVE]` add Firefox Add-ons).

**AlternativeTo**

- Platforms: Chrome, Microsoft Edge, Brave (`[FIREFOX LIVE]` + Firefox). License: Free / Proprietary.
- Category: Games → Game utilities (or "Gaming tools").
- Tags: `mtg`, `magic-the-gathering`, `match-tracker`, `deck-tracker`, `privacy-focused`, `local-first`, `browser-extension`.
- Description:

```text
Free, local-first match tracker for Magic: The Gathering played on the endstep.cc web client. Logs matches and games automatically, shows exact draw odds and the opponent's cards and likely archetype in an in-game overlay, remembers your sideboarding per matchup, and keeps win rates (overall, per archetype, play vs draw) on your device. No account, no ads; anonymous stats only on opt-in. Not affiliated with Endstep or Wizards of the Coast.
```

- "Alternative to": only list tools a user would genuinely compare (other MTG deck/match trackers);
  don't claim feature parity. Arena/MTGO trackers target other clients: say so if you list them.

---

## 4. Discord

### 4.1 Ask the mods first (any server, especially endstep.cc's)

```text
Hi! I'm the developer of TapLens, a free browser extension that tracks your own Magic matches on endstep.cc (logs games, draw odds, sideboard memory; data stays on the user's device, read-only, never sends anything to the game). It's independent and not affiliated with Endstep. Would it be OK to share it in #<channel>? Happy to adjust or not post if you'd rather not.
```

### 4.2 General MTG server (#tools / #self-promo)

```text
**TapLens**: free match tracker for Magic on endstep.cc (I'm the dev)
• logs matches & games automatically, Bo3 included
• in-game overlay: exact draw odds, opponent's cards + likely archetype (collapses to one icon)
• remembers your real sideboarding per matchup, shown between games
• win rates per deck / archetype / play vs draw, PDF decklist + guide
No account, data stays on your device, anonymous stats only if you opt in.
Chrome · Edge · Brave (Firefox soon) → <https://taplens.it>
Compatible with endstep.cc, not affiliated with Endstep or WotC.
```

### 4.3 endstep.cc community (only after a mod's OK)

```text
Hey all, with the mods' OK: I made **TapLens**, a free extension that keeps notes while you play here.
It only reads what your own client already shows you (never sends anything to the game), logs your matches, shows draw odds and the opponent's likely archetype using the same live metagame names you see on the site, and remembers how you sided in each matchup.
Everything stays in your browser. <https://taplens.it>
Independent project, not affiliated with Endstep. Bugs/feedback → reply here or the "Report a bug" button in the extension.
```

### 4.4 Short follow-up (release note style, for servers where it was welcome)

```text
TapLens 0.6.0 is out: live Pioneer & Standard archetypes from rated + casual play, an "Other…" option in the in-game opponent picker, rename/delete custom deck names, and backups that include sideboard guides. Free, local-first → <https://taplens.it>
```

---

## 5. `[FIREFOX LIVE]` swaps

Once AMO approves the listing:

- "Chrome/Edge/Brave; Firefox coming soon" → "Chrome, Edge, Brave and Firefox"
- add the AMO link next to the Chrome Web Store link
- HN comment answer about Firefox → "Also on addons.mozilla.org: <link>"
- a short "now on Firefox" post is a legitimate second touchpoint for r/firefox and Firefox-related
  Discords (lead with the privacy model: `data_collection_permissions`, opt-in, local-first).
