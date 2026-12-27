<div align="center">

<img src="apps/web/public/favicon.svg" width="96" height="96" alt="TapLens logo">

<h1>TapLens</h1>

[![CI build status on main (see the latest runs)](https://github.com/Devhook-GmbH/taplens/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/Devhook-GmbH/taplens/actions/workflows/ci.yml?query=branch%3Amain) [![Live service status (see the status page)](https://pulse.dev-pulse.it/api/v1/badges/taplens/status.svg)](https://pulse.dev-pulse.it/status/taplens) [![Uptime over the last 90 days (see the status page)](https://pulse.dev-pulse.it/api/v1/badges/taplens/uptime.svg)](https://pulse.dev-pulse.it/status/taplens) [![Latest release version (see the release notes)](https://img.shields.io/github/v/release/Devhook-GmbH/taplens?display_name=release&label=release)](https://github.com/Devhook-GmbH/taplens/releases/latest) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

</div>

Automatic Magic: The Gathering match tracking in the browser: a Manifest V3 extension compatible
with the [endstep.cc](https://endstep.cc) web client, with an in-game overlay, match history, deck
statistics and sideboard guides. Your data stays on your device. A product by **Devhook S.r.l.**,
licensed under [Apache-2.0](LICENSE).

> TapLens is an independent project, not affiliated with, sponsored or endorsed by Endstep or Wizards
> of the Coast. Magic: The Gathering is a trademark of Wizards of the Coast LLC.

## Compatibility

| Area              | Supported                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| Game client       | [endstep.cc](https://endstep.cc) web client only (not MTG Arena, not Magic Online)               |
| Chromium browsers | Chrome, Edge, Brave and other Chromium browsers with Manifest V3, version 120 or later           |
| Firefox           | Desktop, version 142 or later                                                                     |
| Safari, mobile    | Not supported                                                                                     |
| Extension version | Only the latest store release receives fixes                                                      |
| Languages         | English (default), Italian, German, Spanish, French                                               |

The integration with the game client is a versioned contract
([`packages/shared/src/endstep/contract.ts`](packages/shared/src/endstep/contract.ts)) checked once
a day by a read-only canary. When endstep.cc changes, the extension goes passive instead of guessing.

## Quick start (local only, no accounts needed)

```sh
corepack enable            # uses the pnpm version pinned in package.json
pnpm install               # dependencies + git hooks (lefthook)
cp apps/web/.env.example apps/web/.env
cp apps/extension/.env.example apps/extension/.env
pnpm dev:web               # http://localhost:4321
pnpm dev:extension         # extension dev build with hot reload
pnpm verify                # lint + typecheck + unit tests + build (run before every push)
pnpm test:e2e              # Playwright (first: pnpm --filter @taplens/web exec playwright install chromium)
```

Prerequisites: Node ≥ 22.12, pnpm 10, [gitleaks](https://github.com/gitleaks/gitleaks#installing)
(required: the hooks block commits and pushes without secret scanning). Optional: OpenTofu ≥ 1.10,
Supabase CLI, Deno.

## Repository layout

| Path                            | Contents                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| `apps/extension`                | WXT + React + Tailwind v4 + Dexie extension (in-game overlay, popup, dashboard, background)  |
| `apps/web`                      | Static Astro landing (EN/IT/DE/ES/FR), legal pages, SEO, `/llms.txt`, `/admin` dashboard      |
| `packages/shared`               | Zod schemas, domain logic, configuration contracts, endstep.cc contract                      |
| `packages/ui`                   | Shared React overlay and design tokens                                                       |
| `tools/`                        | Release e-mail, canary, CI policy tests, build-output quality gates, monitoring as code      |
| `supabase/`                     | Postgres migrations (Row Level Security everywhere) and Edge Functions                       |
| `infra/`                        | OpenTofu: hosting, DNS, Supabase project                                                     |
| `docs/`                         | [Architecture](docs/architecture.md), [ADRs](docs/adr), [privacy by design](docs/privacy-by-design.md) (in Italian) |

## Contributing

Issues first: open an issue, wait for the maintainer's approval, then send a pull request from a
branch. The full workflow, the scope and the quality gates are in [CONTRIBUTING.md](CONTRIBUTING.md).
AI coding agents start from [AGENTS.md](AGENTS.md). Security reports: [SECURITY.md](SECURITY.md).
Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).

Thanks to everyone who has reported a bug, proposed an improvement or sent a fix: see the
[contributors](https://github.com/Devhook-GmbH/taplens/graphs/contributors).

## License

[Apache License 2.0](LICENSE). The TapLens name and logo are not licensed for reuse: see
[NOTICE](NOTICE).
