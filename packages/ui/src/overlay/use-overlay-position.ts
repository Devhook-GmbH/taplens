import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type Corner,
  clampPosition,
  cornerOf,
  DRAG_THRESHOLD,
  drawnSize,
  type Edges,
  keepAnchored,
  nudgeOffset,
  type PanelSize,
  type Point,
  resizeRect,
  type Size,
  tooSmall,
} from './position';

/** Presses on these never start a drag (their own click must work); `[data-drag-handle]` always may. */
const CONTROLS = 'button:not([data-drag-handle]),select,a,input,textarea,label';
const isControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest(CONTROLS) !== null;

/**
 * The box the overlay stays inside: the window, or (`contained`) its positioned parent's padding box,
 * the reference of `position: absolute` coordinates.
 */
const areaOf = (element: HTMLElement | null, contained: boolean): Size => {
  const parent = contained ? element?.offsetParent : null;
  return parent
    ? { width: parent.clientWidth, height: parent.clientHeight }
    : { width: window.innerWidth, height: window.innerHeight };
};

/**
 * Layout box of the overlay, ignoring transforms: the open animation scales the panel for 420 ms,
 * and a transformed rect would skew every size-based decision (anchoring, clamping). offsetLeft/Top
 * are viewport coordinates for `position: fixed`, and parent coordinates for `absolute`.
 */
const measure = (element: HTMLElement) => ({
  origin: { x: element.offsetLeft, y: element.offsetTop },
  size: { width: element.offsetWidth, height: element.offsetHeight },
});

interface Drag {
  readonly id: number;
  readonly startX: number;
  readonly startY: number;
  readonly origin: Point;
  readonly size: Size;
  /** Resizing by these edges; `null` = moving the whole box. */
  readonly edges: Edges | null;
  /** The drawn size when the resize began: kept if the resize ends in a collapse. */
  readonly before: PanelSize | null;
  moved: boolean;
  last: Point;
  lastSize: PanelSize;
}

/**
 * Position and size of the floating overlay (pill or panel). Position `null` = the default
 * bottom-right anchor (CSS); size `null` = the panel's default size (CSS). Both are controlled when
 * given (persisted preferences), uncontrolled otherwise. Only explicit changes are reported (drag or
 * resize end, arrow keys, collapse ⇄ expand, reset); clamping after a window resize is display-only,
 * so a larger window restores the chosen spot. A resize released under `COLLAPSE_BELOW` collapses
 * the panel instead (`onCollapse`) and keeps the size it had before.
 */
export const useOverlayPosition = ({
  enabled,
  position,
  onChange,
  size,
  onSizeChange,
  onCollapse,
  box,
  collapsed,
  contained = false,
}: {
  enabled: boolean;
  position: Point | null | undefined;
  onChange: ((position: Point | null) => void) | undefined;
  size?: PanelSize | null | undefined;
  onSizeChange?: ((size: PanelSize | null) => void) | undefined;
  onCollapse?: () => void;
  /** The element that moves (pill wrapper or panel): measured after every render. */
  box: RefObject<HTMLElement | null>;
  collapsed: boolean;
  /** Clamp to the positioned parent instead of the window (`placement="contained"`). */
  contained?: boolean;
}) => {
  const viewport = () => areaOf(box.current, contained);
  const [pos, setPos] = useState<Point | null>(position ?? null);
  const [sized, setSized] = useState<PanelSize | null>(size ?? null);
  const [dragging, setDragging] = useState(false);
  /** A resize is under way and, released now, would collapse the panel (the hint shows). */
  const [shrinking, setShrinking] = useState(false);
  const posRef = useRef(pos);
  posRef.current = pos;
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const measured = useRef<{ size: Size; collapsed: boolean } | null>(null);
  /** Corner kept since the last explicit move: collapse returns the pill exactly where it was. */
  const corner = useRef<Corner | null>(null);

  // Controlled: follow the stored value (another tab moved it, or the first read resolved).
  const key = position ? `${position.x},${position.y}` : position === null ? 'default' : 'uncontrolled';
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the value identity of `position`.
  useEffect(() => {
    if (position === undefined) return;
    const size = measured.current?.size;
    setPos(position && size ? clampPosition(position, size, viewport()) : position);
  }, [key]);
  const sizeKey = size ? `${size.width}x${size.height}` : String(size);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sizeKey` is the value identity of `size`.
  useEffect(() => {
    if (size !== undefined) setSized(size);
  }, [sizeKey]);

  const commit = useCallback(
    (next: Point | null, keepCorner = false) => {
      if (!keepCorner) corner.current = null; // a new spot: its corner is decided at the next toggle
      setPos(next);
      onChange?.(next);
    },
    [onChange],
  );

  // After every render: a size change keeps the anchored corner; the first measure only clamps.
  useLayoutEffect(() => {
    const element = box.current;
    if (!enabled || !element) return;
    const { size } = measure(element);
    const previous = measured.current;
    measured.current = { size, collapsed };
    const current = posRef.current;
    if (!current || drag.current) return;
    if (!previous) {
      const clamped = clampPosition(current, size, viewport());
      if (clamped.x !== current.x || clamped.y !== current.y) setPos(clamped);
      return;
    }
    if (previous.size.width === size.width && previous.size.height === size.height) return;
    corner.current ??= cornerOf(current, previous.size, viewport());
    const next = keepAnchored(current, previous.size, size, viewport(), corner.current);
    if (next.x === current.x && next.y === current.y) return;
    // Collapse ⇄ expand is the player's action: remember it. Content growth only displays.
    if (previous.collapsed !== collapsed) commit(next, true);
    else setPos(next);
  });

  useEffect(() => {
    if (!enabled) return;
    const onResize = () => {
      const current = posRef.current;
      const size = measured.current?.size;
      if (!current || !size) return;
      const clamped = clampPosition(current, size, areaOf(box.current, contained));
      if (clamped.x !== current.x || clamped.y !== current.y) setPos(clamped);
    };
    // A contained overlay's parent only resizes with the window (the landing frame): same listener.
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [enabled, contained, box]);

  const start = (event: PointerEvent<HTMLElement>, edges: Edges | null) => {
    suppressClick.current = false;
    const element = box.current;
    if (!enabled || !element || event.button !== 0 || (!edges && isControl(event.target))) {
      // A press on the handle itself (pill, lens) is ours even when we do not drag.
      return;
    }
    event.stopPropagation();
    const { origin, size: measuredSize } = measure(element);
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin,
      size: measuredSize,
      edges,
      before: sized,
      moved: false,
      last: posRef.current ?? origin,
      lastSize: sized ?? {},
    };
    try {
      // Captured by the pressed handle (header logo, pill, grip), not the header around it: the browser
      // sends the click to the common ancestor of press and release targets, and the logo needs its own.
      const handle = event.target instanceof Element ? event.target.closest('[data-drag-handle]') : null;
      (handle ?? event.currentTarget).setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointer: dragging still works while the pointer is over us.
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      current.moved = true;
      setDragging(true);
    }
    if (current.edges) {
      const { width, height, ...point } = resizeRect(
        current.origin,
        current.size,
        current.edges,
        dx,
        dy,
        viewport(),
      );
      current.last = point;
      current.lastSize = drawnSize(current.before, { width, height }, current.edges);
      setSized(current.lastSize);
      setShrinking(tooSmall(current.lastSize));
    } else {
      current.last = clampPosition(
        { x: current.origin.x + dx, y: current.origin.y + dy },
        current.size,
        viewport(),
      );
    }
    setPos(current.last);
  };

  const onPointerEnd = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    event.stopPropagation();
    drag.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Not captured (see above).
    }
    if (!current.moved) return;
    suppressClick.current = true; // the click that follows a drag must not toggle the overlay
    setDragging(false);
    commit(current.last);
    if (!current.edges) return;
    setShrinking(false);
    if (tooSmall(current.lastSize)) {
      // Too small to use: collapse, and reopen at the last usable size.
      setSized(current.before);
      onCollapse?.();
    } else onSizeChange?.(current.lastSize);
  };

  /** Arrow keys move by 8 px, Shift + arrow by 40 px; other keys pass through. */
  const onNudgeKey = (event: KeyboardEvent<HTMLElement>) => {
    const element = box.current;
    const offset = nudgeOffset(event.key, event.shiftKey);
    if (!enabled || !element || !offset || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const { origin, size } = measure(element);
    const from = posRef.current ?? origin;
    commit(clampPosition({ x: from.x + offset.x, y: from.y + offset.y }, size, viewport()));
  };

  /** True once if the click being handled ends a drag (and must be ignored). */
  const consumeDragClick = () => {
    const wasDrag = suppressClick.current;
    suppressClick.current = false;
    return wasDrag;
  };

  const gesture = { onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
  return {
    position: enabled ? pos : null,
    size: enabled ? sized : null,
    dragging,
    shrinking,
    dragHandlers: { onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, null), ...gesture },
    /** Pointer handlers for the handle of an edge or corner (`n`, `se`…). */
    resizeHandlers: (edges: Edges) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, edges),
      ...gesture,
    }),
    onNudgeKey,
    consumeDragClick,
    /** Back to the default corner and the default size. */
    reset: () => {
      commit(null);
      setSized(null);
      onSizeChange?.(null);
    },
  };
};
