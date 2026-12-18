import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { LOCALES, type Locale } from '@taplens/shared/i18n';

/** Every public page in every language: `/`, `/it`, …, `/privacy`, `/de/cookie`, … */
export const publicPages = (): Array<{ locale: Locale; path: string }> =>
  LOCALES.flatMap((locale) => {
    const prefix = locale === 'en' ? '' : `/${locale}`;
    return ['/', '/privacy', '/cookie', '/updates', '/support'].map((p) => ({
      locale,
      path: p === '/' ? prefix || '/' : `${prefix}${p}`,
    }));
  });

/** The 375×812 projects (every engine; Firefox has no `isMobile` emulation, so use the viewport). */
export const isMobileViewport = (viewport: { width: number } | null) =>
  viewport !== null && viewport.width <= 500;

/** WCAG 2.1 AA (+ 2.2 AA) blocking gate: zero violations of any impact. */
export const expectNoAxeViolations = async (page: Page, include?: string) => {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  expect(
    violations.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.join(' ')) })),
    `axe violations on ${page.url()}`,
  ).toEqual([]);
};

/** Fails on horizontal scrolling (layout wider than the viewport). */
export const expectNoHorizontalOverflow = async (page: Page) => {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(innerWidth);
};

/**
 * Touch targets ≥ 44×44 CSS px, or — when smaller — no other target inside the 44×44 square
 * centred on it (adequate spacing). Inline links inside running text are exempt (WCAG 2.5.8).
 */
export const touchTargetProblems = (page: Page) =>
  page.evaluate(() => {
    const MIN = 44;
    const selector =
      'a[href], button, summary, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="switch"]';
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return (
        r.width > 1 &&
        r.height > 1 &&
        s.visibility !== 'hidden' &&
        s.display !== 'none' &&
        !el.closest('[inert]')
      );
    };
    const inlineInText = (el: Element) => {
      if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false;
      const parent = el.parentElement;
      return !!parent && /\S/.test((parent.textContent ?? '').replace(el.textContent ?? '', ''));
    };
    const targets = [...document.querySelectorAll(selector)].filter((el) => visible(el) && !inlineInText(el));
    const boxes = targets.map((el) => el.getBoundingClientRect());
    const problems: string[] = [];
    targets.forEach((el, i) => {
      const r = boxes[i] as DOMRect;
      if (r.width >= MIN - 0.5 && r.height >= MIN - 0.5) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const zone = { left: cx - MIN / 2, right: cx + MIN / 2, top: cy - MIN / 2, bottom: cy + MIN / 2 };
      const crowded = boxes.some(
        (o, j) =>
          j !== i &&
          !targets[j]?.contains(el) &&
          !el.contains(targets[j] as Element) &&
          o.left < zone.right &&
          o.right > zone.left &&
          o.top < zone.bottom &&
          o.bottom > zone.top,
      );
      if (crowded) {
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40);
        problems.push(`${el.tagName.toLowerCase()} "${name}" ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    });
    return problems;
  });

/** Describes the focused element (piercing open shadow roots) and whether its focus ring is visible. */
export const focusedElement = (page: Page) =>
  page.evaluate(() => {
    let el: Element | null = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) > 0;
    const ring = s.boxShadow !== 'none' && s.boxShadow !== '';
    const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 50);
    const id = el.id || el.getAttribute('name') || el.getAttribute('href') || '';
    return { key: `${el.tagName.toLowerCase()}|${label}|${id}`, visibleRing: outline || ring };
  });

/**
 * Waits until every Astro island is hydrated. Islands use `client:visible` (hydrate on scroll, so
 * mobile Lighthouse/TBT stays low): bring each one into view first, then wait for `ssr` to go.
 */
export const hydrateIslands = async (page: Page) => {
  // Every island (not only `[ssr]` ones): one may hydrate between listing and scrolling.
  for (const island of await page.locator('astro-island').all()) await island.scrollIntoViewIfNeeded();
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
};
