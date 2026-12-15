# Changelog

## [0.3.0](https://github.com/Devhook-GmbH/taplens/compare/extension-v0.2.0...extension-v0.3.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* **extension:** telemetry is opt-in; previous opt-out preferences are discarded and every user starts with statistics off.

### Features

* **extension:** anonymous telemetry only after an explicit opt-in ([a6c4554](https://github.com/Devhook-GmbH/taplens/commit/a6c45540f15685102a3ab2821df23884d83f58ae))
* **extension:** app-shell dashboard with light and dark themes ([b06df4b](https://github.com/Devhook-GmbH/taplens/commit/b06df4be8e354e0564cc04abead54c0aae54f154))
* **extension:** brand icons with a 96 px safe area for the Chrome Web Store, plus 64/96 for Firefox ([35fc375](https://github.com/Devhook-GmbH/taplens/commit/35fc37537738b851099c46e158d74b0b658d4a97))
* **extension:** dashboard page with history, filters, win-rate charts and local backup ([2db92de](https://github.com/Devhook-GmbH/taplens/commit/2db92de46f5bd1c157aaff224709f6e74575515d))
* **extension:** decks grouped by format and folder, import from text as a secondary action ([f6d7c8a](https://github.com/Devhook-GmbH/taplens/commit/f6d7c8a9a31d2ea42ff689765e2d521790a1869b))
* **extension:** declare the account's Firefox data collection behind the flag ([61db6a9](https://github.com/Devhook-GmbH/taplens/commit/61db6a9e80a69a65b96ab858143dc8c0871d1615))
* **extension:** exact draw odds in the overlay for the active deck ([1d7f45b](https://github.com/Devhook-GmbH/taplens/commit/1d7f45bf4a5d40ffd688ce8ea506574788d5cc4b))
* **extension:** import decklists and link the active deck to every saved match ([0ed7b64](https://github.com/Devhook-GmbH/taplens/commit/0ed7b6430687eca58b56e5f441a1be2a982d6a5c))
* **extension:** live endstep.cc metagame, every saved deck read once, an overlay that recovers ([ea2a89e](https://github.com/Devhook-GmbH/taplens/commit/ea2a89e347ea9e636cca9b55ba4d453133c01e94))
* **extension:** one live theme for dashboard, popup and overlay; five-item sidebar with Settings ([0983baf](https://github.com/Devhook-GmbH/taplens/commit/0983baf6560125b065ea82cef06c98b0096596e9))
* **extension:** optional free account with e-mail code sign-in and cloud sync (behind a flag) ([6bff7d1](https://github.com/Devhook-GmbH/taplens/commit/6bff7d12aa62f4a10f24020c74266c028f8bbaa7))
* **extension:** own deck from the game client, one card per row, learnt sideboard plans ([c774c5f](https://github.com/Devhook-GmbH/taplens/commit/c774c5fb501039538126832da2e67eaecfb39246))
* **extension:** post-match archetype confirmation, a 30-archetype catalogue and opt-in telemetry ([80d1d57](https://github.com/Devhook-GmbH/taplens/commit/80d1d576326fbf1d28469bc10c2a6ae7c771c4b2))
* **extension:** proper format names in pickers, filters, guides and the overlay ([1637215](https://github.com/Devhook-GmbH/taplens/commit/16372150dd29c03f0f3b6b60ec3861c58b8e748b))
* **extension:** read the client's match details, saved decks and sideboarding answer ([3dc23e4](https://github.com/Devhook-GmbH/taplens/commit/3dc23e4d7d75d7baf832657616ba3fb91ad2431b))
* **extension:** recognise own decks, formats and archetypes from a weekly metagame catalogue ([de64b67](https://github.com/Devhook-GmbH/taplens/commit/de64b67342208cfc9d3ef2524d87f1aec0d4ce23))
* **extension:** saved decks from the game client become synced decks with revisions ([91c5d97](https://github.com/Devhook-GmbH/taplens/commit/91c5d97e6adb8a19194c7d5b0bd949b7ae2bd6d8))
* **extension:** sideboard guides in the dashboard, the overlay from game 2, and PDF export ([f2b9902](https://github.com/Devhook-GmbH/taplens/commit/f2b99027bbdb1b198ec56e7e58b7e64eccab2c8b))
* **extension:** spectator mode, a watched match is shown but never recorded ([be6d277](https://github.com/Devhook-GmbH/taplens/commit/be6d277f3fd7e556fecd7c9cdeeacf18ef0bad36))
* **extension:** track endstep.cc matches from the game stream and save them locally ([385eb2a](https://github.com/Devhook-GmbH/taplens/commit/385eb2ac6668c383cd431976c7241cfca3d7a64a))
* **extension:** two-column in-game overlay you can drag anywhere ([68dca20](https://github.com/Devhook-GmbH/taplens/commit/68dca20c11bf26a21bb3a4cee998b95fec5430dc))
* **extension:** zero data loss across updates, with a pre-migration snapshot ([5e64957](https://github.com/Devhook-GmbH/taplens/commit/5e64957644a575a3dc615037a8a406944c27189c))


### Bug Fixes

* **extension:** a failed or stale catalogue check never replaces the cached copy ([24cbaf4](https://github.com/Devhook-GmbH/taplens/commit/24cbaf446b5c7901ca3826c4bc77428d08f78509))
* **extension:** reconcile the client's deck in its format; no 0 % estimates on screen ([5ef3bdf](https://github.com/Devhook-GmbH/taplens/commit/5ef3bdf59b03630ece5dbeadec889be9e3f78df7))
* **extension:** retire the overlay when the extension context is invalidated ([e82f2d4](https://github.com/Devhook-GmbH/taplens/commit/e82f2d4fc1be9c39629360f0b8f557e3ed2ba550))
* **extension:** the daily catalogue check never leaves an unhandled rejection ([8e2e9ca](https://github.com/Devhook-GmbH/taplens/commit/8e2e9ca086b5478167af7f96038402a8529270a0))
* **extension:** the select popup follows its control instead of closing on scroll ([c0bb079](https://github.com/Devhook-GmbH/taplens/commit/c0bb0791f9e4bd6c5798739d374493637679c0fb))


### Performance

* **extension:** the overlay stylesheet scans only what the overlay renders ([d0df699](https://github.com/Devhook-GmbH/taplens/commit/d0df699af7f404d777cc63bcbb7bd8d1764b844b))
* **shared:** keep deck recognition and game-message schemas out of shared extension chunks ([9540fc9](https://github.com/Devhook-GmbH/taplens/commit/9540fc9a04e2c11a7f83d151ff86944d68d0530c))

## [0.2.0](https://github.com/Devhook-GmbH/taplens/compare/extension-v0.1.0...extension-v0.2.0) (2026-12-13)


### Features

* **extension:** five languages, live switching and a Firefox MV3 target ([dc22e4e](https://github.com/Devhook-GmbH/taplens/commit/dc22e4e6a8191891b2f089886e10c041c83c80c8))
* initial monorepo scaffolding, IaC, CI/CD and MVP ([d40ecb8](https://github.com/Devhook-GmbH/taplens/commit/d40ecb825fc8b3999ccc54bfdfb6040ef475a90c))
* **shared:** add five-language i18n core with master-derived contracts ([5dea990](https://github.com/Devhook-GmbH/taplens/commit/5dea990e52c8eca670167ebc97216dc5f0a90b72))
* **web:** add admin dashboard with metrics and bug-report triage ([5cc02ac](https://github.com/Devhook-GmbH/taplens/commit/5cc02ac0a879b1be1b0f16912c4c376e213fadcb))


### Bug Fixes

* **extension:** assert the tracker p99 budget on the best of three rounds ([444f6f7](https://github.com/Devhook-GmbH/taplens/commit/444f6f7de8e8dc801fa94397f7e6e7d9a7a66f71))
* **extension:** generate WXT types before the performance suite ([3d6edbb](https://github.com/Devhook-GmbH/taplens/commit/3d6edbb411a84f4806ceb8aca33d6a680cc552ac))
* **extension:** make the unit suite hermetic for the manifest env check ([3bc79e8](https://github.com/Devhook-GmbH/taplens/commit/3bc79e8d1e3c282e30dbd31568842dc6f2904b66))


### Performance

* **extension:** add match-tracker stress and memory suite as a CI gate ([8d7ed9d](https://github.com/Devhook-GmbH/taplens/commit/8d7ed9df1e3732e78f09e2aaadfc3feb38568024))
