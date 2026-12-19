# TapLens: build from source (Mozilla Add-ons review)

This archive is the part of the TapLens repository that the Firefox package is built from:
the root workspace manifests and lockfile, `apps/extension` (the add-on), and the two workspace
packages it imports, `packages/shared` and `packages/ui`.

## Requirements

- Linux or macOS
- Node.js 22, at least 22.12.0 (see `.nvmrc`)
- pnpm 10.34.7: `corepack enable` picks the version from `package.json` (`packageManager`)

## Build

Run these from the root of the extracted archive:

```sh
corepack enable
pnpm install --frozen-lockfile --ignore-scripts
set -a; . apps/extension/amo-build.env; set +a
pnpm --filter @taplens/extension build:firefox
```

The output is in `apps/extension/.output/firefox-mv3/`. It is the content of the submitted
package `taplens-<version>-firefox.zip`.

`apps/extension/amo-build.env` holds the public build values of this exact release: site URL, API
base URL, Supabase URL and publishable key, publisher name and URL, add-on id and feature flag. They are
compiled into the bundle by design and none of them is a secret. The build reads them from the
environment, as the release workflow does.

`--ignore-scripts` skips the repository's git hook installer, which needs a git checkout. No
dependency needs an install script to build the add-on.

## What the code does

- `src/entrypoints/endstep-tap.content.ts` runs in the page's main world on endstep.cc. It observes
  the game WebSocket in read-only mode and applies a strict allow-list
  (`packages/shared/src/endstep/protocol.ts`).
- `src/entrypoints/endstep.content/` is the overlay, rendered in a Shadow DOM.
- `src/entrypoints/background.ts` handles local storage (IndexedDB) and the only network calls:
  opt-in anonymous statistics and bug reports the user chooses to send.
- The add-on runs no remote code and uses no `eval` or `new Function`.

## Linter warnings

`UNSAFE_VAR_ASSIGNMENT` (innerHTML) in the overlay bundle (`content-scripts/endstep.js` and the
shared chunk used by the popup and dashboard) comes from React DOM (`react-dom`, see the lockfile).
It is React's handling of the `dangerouslySetInnerHTML` prop. TapLens never uses that prop (the
repository's lint gate rejects it), so this code path never runs. The add-on's own code does not
assign `innerHTML` anywhere: it renders text through React only.
