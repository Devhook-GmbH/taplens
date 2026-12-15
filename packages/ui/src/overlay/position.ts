/**
 * Geometry of the draggable overlay: pure functions (no DOM), so the rules are unit-tested and the
 * component only measures and renders. Coordinates are the top-left corner in CSS pixels of the
 * viewport; `null` means the default anchor (bottom-right corner, set by CSS).
 */
export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Minimum gap between the overlay and every viewport edge. */
export const EDGE_MARGIN = 8;
/** A pointer must travel this far (px) before a press becomes a drag: below it, it is a click. */
export const DRAG_THRESHOLD = 4;
/** Arrow-key nudge, and with Shift. */
export const NUDGE_STEP = 8;
export const NUDGE_STEP_LARGE = 40;

const clampAxis = (value: number, size: number, viewport: number, margin: number) => {
  const max = viewport - size - margin;
  // Larger than the viewport: pin to the start edge, so the header (drag handle) stays reachable.
  if (max < margin) return margin;
  return Math.min(Math.max(value, margin), max);
};

/** Keeps the whole box inside the viewport, `margin` px from every edge (whole pixels). */
export const clampPosition = (point: Point, size: Size, viewport: Size, margin = EDGE_MARGIN): Point => ({
  x: Math.round(clampAxis(point.x, size.width, viewport.width, margin)),
  y: Math.round(clampAxis(point.y, size.height, viewport.height, margin)),
});

export interface Corner {
  readonly right: boolean;
  readonly bottom: boolean;
}

/** The viewport corner a box is closest to (by its center). */
export const cornerOf = (point: Point, size: Size, viewport: Size): Corner => ({
  right: point.x + size.width / 2 > viewport.width / 2,
  bottom: point.y + size.height / 2 > viewport.height / 2,
});

/**
 * When the box changes size (collapse ⇄ expand), the corner nearest to the viewport edge it sits
 * against stays put: a pill parked bottom-right expands up and to the left, and collapsing returns
 * it exactly where it was. Pass the corner chosen when the box grew to shrink it back on the same
 * corner (the bigger box's center can sit in the other half of the viewport). The result is clamped.
 */
export const keepAnchored = (
  point: Point,
  from: Size,
  to: Size,
  viewport: Size,
  { right, bottom }: Corner = cornerOf(point, from, viewport),
): Point => {
  return clampPosition(
    {
      x: right ? point.x + from.width - to.width : point.x,
      y: bottom ? point.y + from.height - to.height : point.y,
    },
    to,
    viewport,
  );
};

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** The offset of an arrow key (Shift = large step), or null for any other key. */
export const nudgeOffset = (key: string, shift: boolean): Point | null => {
  const direction = ARROWS[key];
  if (!direction) return null;
  const step = shift ? NUDGE_STEP_LARGE : NUDGE_STEP;
  return { x: direction.x * step, y: direction.y * step };
};

/** Below this size the panel is not usable: releasing a resize there collapses it to the pill. */
export const COLLAPSE_BELOW: Size = { width: 240, height: 150 };
/** The smallest box a resize draws (below the threshold, so the collapse hint has room to show). */
export const RESIZE_FLOOR: Size = { width: 160, height: 96 };

/**
 * The size the player drew for the panel. Only the sides they dragged are set: an edge drag sets one
 * (the other keeps the panel's natural length, which follows its content), a corner drag sets both.
 */
export interface PanelSize {
  readonly width?: number;
  readonly height?: number;
}

/** A drawn side under the threshold makes the panel unusable (unset sides are never too small). */
export const tooSmall = ({ width, height }: PanelSize) =>
  (width ?? COLLAPSE_BELOW.width) < COLLAPSE_BELOW.width ||
  (height ?? COLLAPSE_BELOW.height) < COLLAPSE_BELOW.height;

/** The edge or corner being dragged: any of `n`, `s`, `e`, `w`, or two of them (`se`, `nw`…). */
export type Edges = string;

/**
 * One axis of a resize: `[start, length]` after its start edge (`low`), its end edge (`high`) or
 * neither moved by `delta`. The moved edge stops `margin` px inside the viewport and never brings the
 * length under `floor` (the floor wins when both cannot hold).
 */
const resizeAxis = (
  start: number,
  length: number,
  delta: number,
  edge: 'low' | 'high' | null,
  viewport: number,
  floor: number,
  margin: number,
): readonly [number, number] => {
  const end = start + length;
  if (edge === 'low') {
    const next = Math.min(Math.max(start + delta, margin), end - floor);
    return [next, end - next];
  }
  if (edge === 'high') {
    const next = Math.max(Math.min(end + delta, viewport - margin), start + floor);
    return [start, next - start];
  }
  return [start, length];
};

/**
 * Place and size of the box while an edge or corner is dragged by (dx, dy): the opposite edges stay
 * put; whole pixels. It may go under `COLLAPSE_BELOW` (down to `RESIZE_FLOOR`) to show the hint.
 */
export const resizeRect = (
  origin: Point,
  size: Size,
  edges: Edges,
  dx: number,
  dy: number,
  viewport: Size,
  margin = EDGE_MARGIN,
): Point & Size => {
  const side = (low: string, high: string) =>
    edges.includes(low) ? 'low' : edges.includes(high) ? 'high' : null;
  const [x, width] = resizeAxis(
    origin.x,
    size.width,
    dx,
    side('w', 'e'),
    viewport.width,
    RESIZE_FLOOR.width,
    margin,
  );
  const [y, height] = resizeAxis(
    origin.y,
    size.height,
    dy,
    side('n', 's'),
    viewport.height,
    RESIZE_FLOOR.height,
    margin,
  );
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
};

/** The drawn size after a resize: the sides of the dragged edges change, the others are kept. */
export const drawnSize = (kept: PanelSize | null, box: Size, edges: Edges): PanelSize => ({
  ...kept,
  ...(/[ew]/.test(edges) && { width: box.width }),
  ...(/[ns]/.test(edges) && { height: box.height }),
});

/**
 * Validates a stored size (untrusted): each side is optional, but a side that is set must be a usable
 * length; anything else, or no side at all, means "default size".
 */
export const parseSize = (value: unknown): PanelSize | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { width, height } = value as { width?: unknown; height?: unknown };
  const side = (length: unknown, min: number) =>
    // NaN fails the comparison; Infinity fails the second one.
    typeof length === 'number' && length >= min && length < Number.POSITIVE_INFINITY
      ? Math.round(length)
      : undefined;
  const w = side(width, COLLAPSE_BELOW.width);
  const h = side(height, COLLAPSE_BELOW.height);
  const invalid = (raw: unknown, parsed: number | undefined) => raw !== undefined && parsed === undefined;
  if (invalid(width, w) || invalid(height, h) || (w === undefined && h === undefined)) return null;
  return { ...(w !== undefined && { width: w }), ...(h !== undefined && { height: h }) };
};

/** Validates a stored position (storage is untrusted: anything else means "default anchor"). */
export const parsePosition = (value: unknown): Point | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
    ? { x: Math.round(x), y: Math.round(y) }
    : null;
};
