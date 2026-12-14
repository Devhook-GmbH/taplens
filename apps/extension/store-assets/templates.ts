import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * HTML for the store assets: the neutral game stage the real extension runs on, and the 1280×800 /
 * 440×280 compositions around the captured UI. Colours come from the design tokens (single source);
 * fonts are the landing's self-hosted ones (dev-time read, nothing fetched).
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');

/** `--color-*` values of the design tokens, as plain CSS custom properties. */
const tokens = (() => {
  const css = readFileSync(path.join(repo, 'packages/ui/src/styles/tokens.css'), 'utf8');
  const vars = [...css.matchAll(/(--color-[\w-]+):\s*(#[0-9a-f]{3,8})\s*;/gi)].map(
    ([, k, v]) => `${k}:${v};`,
  );
  return `:root{${vars.join('')}}`;
})();

const font = (family: string, file: string) => {
  const p = path.join(repo, 'apps/web/node_modules/@fontsource-variable', file);
  if (!existsSync(p)) return '';
  const data = readFileSync(p).toString('base64');
  return `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${data}) format('woff2');font-weight:100 900;font-display:block}`;
};
const fonts = [
  font(
    'Bricolage Grotesque Variable',
    'bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2',
  ),
  font('Hanken Grotesk Variable', 'hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2'),
].join('');

const logo = readFileSync(path.join(repo, 'apps/web/public/favicon.svg'), 'utf8').replace(
  /<title>.*?<\/title>/,
  '',
);

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

const base = `${tokens}${fonts}
*{box-sizing:border-box;margin:0}
html,body{background:var(--color-ink-950);color:var(--color-ink-50);-webkit-font-smoothing:antialiased}
.display{font-family:'Bricolage Grotesque Variable',ui-sans-serif,sans-serif}
.sans{font-family:'Hanken Grotesk Variable',ui-sans-serif,sans-serif}`;

// ── Game stage ─────────────────────────────────────────────────────────────────────────────────

export interface StageBoard {
  readonly opponent: readonly string[];
  readonly own: readonly string[];
  readonly opponentHand: number;
  readonly ownHand: number;
}

const cardEl = (name: string, side: 'opp' | 'own') =>
  `<div class="card ${side}"><span>${esc(name)}</span></div>`;
const backs = (n: number) => Array.from({ length: n }, () => '<div class="back"></div>').join('');

/** Inner HTML of the stage's four board slots (to redraw the board between shots, same page). */
export const boardParts = (board: StageBoard) => ({
  oppHand: backs(board.opponentHand),
  oppRow: board.opponent.map((n) => cardEl(n, 'opp')).join(''),
  ownRow: board.own.map((n) => cardEl(n, 'own')).join(''),
  ownHand: backs(board.ownHand),
});

/**
 * Abstract tabletop: not the look of any real client. It carries only the two semantic hooks the
 * detector reads (game root, own board with its seat); the game itself arrives on the socket.
 */
export const stageHtml = (
  board: StageBoard,
) => `<!doctype html><html><head><meta charset="utf-8"><title>Game</title>
<style>${base}
body{height:100vh;overflow:hidden;background:radial-gradient(120% 90% at 40% 50%,var(--color-ink-800),var(--color-ink-950))}
.table{position:absolute;inset:0;display:grid;grid-template-rows:1fr 1fr;padding:18px 24px}
.half{display:flex;flex-direction:column;justify-content:center;gap:12px}
.half.own{border-top:1px solid color-mix(in srgb,var(--color-ink-500) 35%,transparent)}
.row{display:flex;gap:8px;flex-wrap:wrap;max-width:280px}
.hand{display:flex;gap:4px}
.card{width:62px;height:86px;border-radius:7px;padding:5px;font:600 8px/1.2 'Hanken Grotesk Variable',sans-serif;
  background:linear-gradient(160deg,var(--color-ink-600),var(--color-ink-800));border:1px solid var(--color-ink-500);color:var(--color-ink-100)}
.card.opp{border-color:color-mix(in srgb,var(--color-flare-500) 45%,var(--color-ink-500))}
.card.own{border-color:color-mix(in srgb,var(--color-lens-500) 45%,var(--color-ink-500))}
.back{width:30px;height:42px;border-radius:4px;background:repeating-linear-gradient(45deg,var(--color-ink-700) 0 6px,var(--color-ink-800) 6px 12px);border:1px solid var(--color-ink-600)}
.life{font:700 18px/1 'Bricolage Grotesque Variable',sans-serif;color:var(--color-ink-200)}
</style></head><body><div id="root">
<div data-testid="game-root" class="table">
  <div class="half opp" data-board-view="opponent" data-board-seat="1">
    <div class="hand" id="opp-hand">${boardParts(board).oppHand}</div>
    <div class="row" id="opp-row">${boardParts(board).oppRow}</div>
    <div class="life">20</div>
  </div>
  <div class="half own" data-board-view="own" data-board-seat="0">
    <div class="life">17</div>
    <div class="row" id="own-row">${boardParts(board).ownRow}</div>
    <div class="hand" id="own-hand">${boardParts(board).ownHand}</div>
  </div>
</div></div>
<script>
  setTimeout(() => {
    const game = new WebSocket('wss://c1.endstep.cc/play/store-assets/ws');
    game.addEventListener('message', () => { window.__frames = (window.__frames || 0) + 1; });
  }, 200);
</script></body></html>`;

// ── Compositions ──────────────────────────────────────────────────────────────────────────────

const brand = `<div class="brand">${logo}<span class="display">TapLens</span></div>`;

/**
 * 1280×800 screenshot: caption on the left, the real UI capture on the right. With `split`, a second
 * capture of the same view fills the lower-right triangle (dark and light theme in one picture).
 */
export const shotHtml = (opts: {
  readonly title: string;
  readonly body: string;
  readonly image: Buffer;
  readonly split?: Buffer;
  readonly lang: string;
}) => `<!doctype html><html lang="${esc(opts.lang)}"><head><meta charset="utf-8"><style>${base}
body{width:1280px;height:800px;overflow:hidden;position:relative;
  background:radial-gradient(90% 70% at 85% 60%,color-mix(in srgb,var(--color-lens-500) 14%,var(--color-ink-950)),var(--color-ink-950) 70%)}
.brand{display:flex;align-items:center;gap:12px;font-size:24px;font-weight:700;color:var(--color-ink-50)}
.brand svg{width:40px;height:40px}
.text{position:absolute;left:64px;top:0;bottom:0;width:380px;display:flex;flex-direction:column;justify-content:center;gap:24px}
h1{font-size:44px;line-height:1.08;font-weight:700;letter-spacing:-0.02em;color:var(--color-ink-50)}
p{font-size:20px;line-height:1.45;color:var(--color-ink-200)}
.shot{position:absolute;right:48px;top:64px;width:740px;height:672px;border-radius:18px;overflow:hidden;
  border:1px solid var(--color-ink-600);box-shadow:0 30px 60px -20px rgb(0 0 0 / .7)}
.shot img{display:block;width:100%;height:100%;object-fit:cover;object-position:left top}
.shot img.split{position:absolute;inset:0;clip-path:polygon(62% 0,100% 0,100% 100%,30% 100%)}
.shot .seam{position:absolute;inset:0;background:linear-gradient(to bottom right,transparent calc(50% - 1px),var(--color-lens-400) 50%,transparent calc(50% + 1px));clip-path:polygon(61.8% 0,62.2% 0,30.2% 100%,29.8% 100%)}
</style></head><body>
<div class="text">${brand}<h1 class="display">${esc(opts.title)}</h1><p class="sans">${esc(opts.body)}</p></div>
<div class="shot"><img alt="" src="data:image/png;base64,${opts.image.toString('base64')}">${
  opts.split
    ? `<img class="split" alt="" src="data:image/png;base64,${opts.split.toString('base64')}"><span class="seam"></span>`
    : ''
}</div>
</body></html>`;

/** 440×280 small promo tile: brand, tagline, and the top of the real overlay (game + archetype). */
export const tileHtml = (opts: {
  readonly tagline: string;
  readonly badge: string;
  readonly image: Buffer;
  readonly lang: string;
}) =>
  `<!doctype html><html lang="${esc(opts.lang)}"><head><meta charset="utf-8"><style>${base}
body{width:440px;height:280px;overflow:hidden;position:relative;
  background:radial-gradient(100% 90% at 100% 100%,color-mix(in srgb,var(--color-lens-500) 22%,var(--color-ink-950)),var(--color-ink-950) 70%)}
.brand{position:absolute;left:28px;top:30px;display:flex;align-items:center;gap:10px;font-size:30px;font-weight:700}
.brand svg{width:44px;height:44px}
.tag{position:absolute;left:28px;top:96px;width:168px;font-size:21px;font-weight:600;line-height:1.15;color:var(--color-ink-50)}
.badge{position:absolute;left:28px;bottom:26px;width:170px;font-size:12.5px;line-height:1.35;color:var(--color-lens-300)}
.ui{position:absolute;right:20px;top:96px;width:212px;height:146px;border-radius:12px;overflow:hidden;border:1px solid var(--color-ink-600);box-shadow:0 18px 36px -12px rgb(0 0 0 / .7)}
.ui img{display:block;width:100%;height:auto}
</style></head><body>
${brand}<div class="tag display">${esc(opts.tagline)}</div><div class="badge sans">${esc(opts.badge)}</div>
<div class="ui"><img alt="" src="data:image/png;base64,${opts.image.toString('base64')}"></div>
</body></html>`;
