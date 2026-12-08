---
paths:
  - "apps/web/**"
  - "apps/extension/**"
  - "packages/ui/**"
---
# UI / UX principles

- **Zero clutter:** one primary action per view; progressive disclosure (tabs, `<details>`, collapse)
  over density. If an element doesn't help the player during a game, it doesn't go in the overlay.
- **Overlay:** must collapse to a single 48px icon, remember that state (`overlay.collapsed.v1`),
  close with `Esc`, never capture page keyboard events, never block the board by default size.
- **Design tokens only:** colours, fonts, radii, easing from `packages/ui/src/styles/tokens.css`
  (`ink-*` surfaces, `lens-*` = the player's own info, `flare-*` = opponent info). No ad-hoc hex.
- **Hierarchy:** display font for headings/numbers that matter, mono + `tabular-nums` for
  probabilities and stats, muted `ink-300/400` for secondary text (≥ 4.5:1 contrast — axe enforces).
- **Motion:** purposeful micro-interactions with `ease-lens`; ≤ 700ms; everything must respect
  `prefers-reduced-motion` (global rule in tokens).
- **Accessibility:** semantic HTML first (`button`, `details`, `progress`, `role="switch"`), visible
  `focus-visible` rings, labelled controls, `aria-expanded` on toggles. E2E runs axe (WCAG 2.1/2.2 AA)
  as a blocking gate with **zero** violations on every page × language × engine × viewport.
- **Touch & keyboard:** touch targets ≥ 44×44 px (or spaced; inline text links exempt), no horizontal
  overflow at 375 px, focus never lost or trapped (after Esc focus lands on the replacing control).
- **Strict CSP compatibility (landing):** no inline `style="…"` attributes in server-rendered HTML;
  use classes, CSS variables via utility classes, or native elements (e.g. `<progress>`).
- **Fonts:** landing self-hosts fonts (no third-party requests — GDPR). The extension uses the system
  fallbacks from the token stacks (no font downloads into third-party pages).
- **i18n:** 5 languages (en default, it, de, es, fr) ship together. One file per language per surface
  (`apps/web/src/i18n`, `apps/web/src/admin/i18n`, `packages/ui/src/overlay/i18n`,
  `apps/extension/src/locales`); the English file is the master (`Messages<typeof en>`), placeholders
  are `{name}`. Builds fail on any missing key/placeholder (`assertCompleteTranslations`).
- The landing page demo renders the real `Overlay` component — change the component, not a mockup.
