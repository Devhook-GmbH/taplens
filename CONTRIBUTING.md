# Contributing to TapLens

Thanks for your interest in TapLens: a privacy-first browser extension that tracks Magic: The
Gathering matches played on the [endstep.cc](https://endstep.cc) web client. This guide explains how
a change gets from an idea to `main`. It applies to people and to the AI coding agents they use
(Claude Code, Codex, Cursor, Copilot, …). Agents also read [`AGENTS.md`](AGENTS.md).

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems
are **never** reported in public issues: see [`SECURITY.md`](SECURITY.md).

## The contribution workflow (mandatory)

**`@alscec` is the sole maintainer.** Only `@alscec` approves issues for implementation, approves
pull requests, merges into `main`, and approves releases to the browser stores and infrastructure
changes. Approvals from anyone else do not count toward merging.

Every contribution follows these four steps. A pull request that skips one is closed without review,
however good the code is.

1. **Open an issue first.** Use the _Bug report_ or _Proposal_ template and describe the problem or
   the proposal: what, why, and the approach you have in mind. Search existing issues first.
2. **Wait for maintainer approval.** Do not write code or open a pull request until the maintainer
   (`@alscec`) has agreed to the approach in the issue and labelled it `approved`. This protects your time: some
   ideas conflict with the privacy model, the bundle budgets or the scope (see below).
3. **Work on a branch from `main` and open a pull request.** Fork the repository, create a short-lived
   branch from the latest `main` (`<type>/<short-topic>`, e.g. `fix/overlay-focus`), and open a pull
   request that links the approved issue (`Closes #123`). Direct pushes to `main` are blocked for
   everyone, including the maintainer.
4. **`@alscec` reviews, approves and merges.** Only `@alscec`, the code owner of every path (see
   [`.github/CODEOWNERS`](.github/CODEOWNERS)), can approve. A pull request is merged, by
   squash, only after the `CI passed` check is green and every review thread is resolved.

```mermaid
flowchart TD
    A["Open an issue<br/>(Bug report or Proposal)"] --> B{"@alscec labels it<br/>approved?"}
    B -- "not yet / declined" --> A
    B -- "approved" --> C["Branch from latest main<br/>type/short-topic, in your fork"]
    C --> D["Commit (Conventional Commits)<br/>local hooks: gitleaks, Biome, commitlint"]
    D --> E["Open a pull request<br/>template + Closes #issue"]
    E --> F["CI: lint, typecheck, tests, build,<br/>E2E, quality and security gates"]
    F --> G{"CI passed?"}
    G -- "no" --> D
    G -- "yes" --> H{"@alscec review<br/>(Code Owner)"}
    H -- "changes requested" --> D
    H -- "approved, threads resolved" --> I["@alscec squash-merges into main"]
    I --> J["main deploys: landing after CI,<br/>extension via release-please"]
```

Small, focused pull requests get reviewed fastest: one concern each, ideally a few hundred lines at
most. Keep your branch rebased on `main`; it should live days, not weeks.

## Scope: what TapLens is compatible with

| Area              | Supported                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Game client       | The [endstep.cc](https://endstep.cc) web client only. Not MTG Arena, Magic Online or other sites.            |
| Browsers          | Chromium-based browsers with Manifest V3 (Chrome, Edge, Brave, …), version 120 or later; Firefox 142 or later (desktop). Safari is not supported. |
| Extension version | Only the latest release in the stores gets fixes. Report bugs against that version.                          |
| Languages         | English (default), Italian, German, Spanish, French, always shipped together.                               |
| Platforms         | Desktop browsers. The landing page also works on mobile; the extension does not target mobile browsers.     |

TapLens reads only what the game client shows the player. Proposals are out of scope, and will be
declined, if they would:

- read hidden information (the opponent's hand or library, anything the client does not show);
- automate game actions, or give an unfair advantage beyond notes and statistics on your own games;
- send match history, decks, usernames or any personal data off the device (except the explicit,
  opt-in features described in the privacy policy);
- call endstep.cc beyond the documented integration contract or its rate limits, or scrape it;
- add analytics, cookies or third-party requests to the landing page;
- use the "Endstep" name in product naming (only "compatible with endstep.cc" is allowed).

TapLens is independent: it is not affiliated with, sponsored or endorsed by Endstep or Wizards of
the Coast.

## Local setup (no accounts, no cloud)

Everything a contributor needs runs on your machine. You do not need any account, API key or access
to our infrastructure: the `.env.example` files hold harmless local placeholders.

Prerequisites: Node.js ≥ 22.12 (see `.nvmrc`), pnpm 10 (via `corepack enable`), and
[gitleaks](https://github.com/gitleaks/gitleaks#installing), which the git hooks require. Optional:
Supabase CLI and Deno (backend work), OpenTofu ≥ 1.10 (infrastructure).

```sh
corepack enable
pnpm install                                     # dependencies + git hooks (lefthook)
cp apps/web/.env.example apps/web/.env           # local placeholders, never commit .env
cp apps/extension/.env.example apps/extension/.env
pnpm dev:web                                     # landing on http://localhost:4321
pnpm dev:extension                               # extension dev build with hot reload
```

To try the extension in a browser, build it (`pnpm --filter @taplens/extension build`) and load
`apps/extension/.output/chrome-mv3` as an unpacked extension (or `firefox-mv3` as a temporary add-on
in Firefox). To use it in a real game you need your own endstep.cc account; automated tests never
touch endstep.cc, they use local fixtures.

## Verify before you open the pull request

CI re-runs all of these, but running them locally saves a round trip. Report failures honestly in the
pull request: never skip or weaken a check to make it pass.

| You changed…                         | Run                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| anything                             | `pnpm verify` (lint, typecheck, unit tests with coverage floors, build)                 |
| the landing page (`apps/web`)        | `pnpm --filter @taplens/web test:e2e` (axe, keyboard, touch), then `pnpm quality`        |
| the extension or `packages/ui`       | `pnpm --filter @taplens/extension test:e2e`, `pnpm quality` (bundle budgets), `pnpm test:perf` for match tracking |
| configuration or workflows           | `pnpm config:check` and `pnpm --filter @taplens/ci-guard test`                           |

Quality gates enforced in CI:

- **Bundle budgets** (gzip) in [`tools/quality/src/budgets.ts`](tools/quality/src/budgets.ts): the
  extension's JS and CSS (per file and in total, Chrome and Firefox builds), the landing's JS chunks,
  CSS and initial JS. Budgets are policy: raising one is a maintainer decision, explained in the
  pull request. Prefer reusing existing code, strings and Tailwind classes.
- **Accessibility:** axe with zero violations on every page, language, engine and viewport;
  keyboard-only and touch-target checks.
- **Lighthouse** on the built landing: Performance ≥ 95, Accessibility, Best Practices and SEO = 100.
- **Coverage floor:** lines 85, branches 80, functions 85, statements 85 (higher for `packages/shared`).
- **Performance:** 1 000 match-tracker DOM events with p99 < 5 ms and no leaks.
- **Security:** secret scanning (gitleaks), SAST (Semgrep), dependency audit + SBOM, workflow
  linting (actionlint, zizmor).

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/), checked by commitlint:
  `type(scope): subject`. Scopes: `web`, `extension`, `shared`, `ui`, `infra`, `backend`, `ci`,
  `deps`, `docs`, `repo`, `release`. Example: `fix(extension): keep overlay focus after Esc`.
- `feat` → minor release, `fix`/`perf` → patch, `!` or `BREAKING CHANGE:` → major. Releases and
  changelogs are automated: never edit versions or `CHANGELOG` files by hand.
- Git hooks run gitleaks, Biome and commitlint on commit, and lint, typecheck and tests on push.
  Never bypass them (`--no-verify`) and never force-push a shared branch.
- Never commit `.env` files, build output (`dist/`, `.output/`, `.wxt/`, `.astro/`), secrets, API
  keys, production URLs or account/project IDs. Configuration enters through environment variables
  validated by Zod schemas in `packages/shared/src/env/`.
- Fill in the pull request template completely.

## Engineering rules in brief

The full, path-scoped rules live in [`.claude/rules/`](.claude/rules) (plain Markdown, readable by
anyone): architecture, privacy, secrets, testing, UI/UX, CI/CD. The essentials:

- **Privacy by design.** Data stays on the device. Telemetry is anonymous, opt-in and limited to the
  reviewed schema in `packages/shared/src/schemas/telemetry.ts`; a change to it needs a privacy
  review and a privacy-policy update in all five languages.
- **Architecture.** `apps/* → packages/ui → packages/shared`; `packages/shared` stays free of DOM,
  framework and I/O code. Zod validates every trust boundary. Content scripts never touch IndexedDB.
- **UI.** Zero clutter, keyboard accessible, reduced-motion safe, design tokens only. The in-game
  overlay always collapses to a single icon.
- **Tests.** A bug fix starts with a regression test; a new user flow gets an E2E test; unhappy paths
  are mandatory. Tests are deterministic and never hit the live site.
- **TypeScript strict**, Biome for lint and format (warnings fail CI), explicit imports only.

### Translations

The landing, the overlay, the extension pages and the admin dashboard each have one dictionary per
language (`apps/web/src/i18n`, `packages/ui/src/overlay/i18n`, `apps/extension/src/locales`,
`apps/web/src/admin/i18n`). English is the master: add a key there first, then in the other four
files. The build fails on any missing key or placeholder (`{name}` style). If you are not fluent in a
language, say so in the pull request: the maintainer will review it. Translation fixes follow the same
issue-first workflow.

### Dependencies

Every new dependency must be justified in the pull request (what it replaces, its size, its
maintenance). pnpm refuses versions published less than 7 days ago, exotic transitive sources and
trust downgrades; do not override these settings.

## Using AI coding agents

AI assistance is welcome, under the same rules as hand-written code:

- Your agent must read [`AGENTS.md`](AGENTS.md) (Claude Code also loads `CLAUDE.md` and
  `.claude/rules/`). Do not override the repository's agent settings to loosen them.
- You are the author: understand, test and be able to explain every line you submit. Say in the
  pull request that an AI agent helped and which one.
- Agents must not open issues or pull requests on their own, push to `main`, bypass hooks, or
  run tools against endstep.cc or our services.
- Large generated rewrites, mass refactors and drive-by "improvements" outside the approved issue are
  declined.

## License

TapLens is licensed under the [Apache License 2.0](LICENSE). By submitting a contribution you agree
that it is licensed under the same terms (section 5 of the license), and you confirm that you have
the right to submit it, including any code produced with AI tools. The "TapLens" name and logo are
not covered by the license (see [`NOTICE`](NOTICE)).
