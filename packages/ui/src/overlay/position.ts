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

/** Validates a stored position (storage is untrusted: anything else means "default anchor"). */
export const parsePosition = (value: unknown): Point | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
    ? { x: Math.round(x), y: Math.round(y) }
    : null;
};
