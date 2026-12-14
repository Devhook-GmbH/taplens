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
  keepAnchored,
  nudgeOffset,
  type Point,
  type Size,
} from './position';

/** Presses on these never start a drag (their own click must work); `[data-drag-handle]` always may. */
const CONTROLS = 'button:not([data-drag-handle]),select,a,input,textarea,label';
const isControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest(CONTROLS) !== null;

const viewport = (): Size => ({ width: window.innerWidth, height: window.innerHeight });

/**
 * Layout box of the fixed overlay, ignoring transforms: the open animation scales the panel for
 * 420 ms, and a transformed rect would skew every size-based decision (anchoring, clamping).
 * For a `position: fixed` element, offsetLeft/Top are viewport coordinates.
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
  moved: boolean;
  last: Point;
}

/**
 * Position of the floating overlay (pill or panel). `null` = the default bottom-right anchor (CSS).
 * Controlled when `position` is given (persisted preference), uncontrolled otherwise. Only explicit
 * moves are reported through `onChange` (drag end, arrow keys, collapse ⇄ expand, reset); clamping
 * after a window resize is display-only, so a larger window restores the chosen spot.
 */
export const useOverlayPosition = ({
  enabled,
  position,
  onChange,
  box,
  collapsed,
}: {
  enabled: boolean;
  position: Point | null | undefined;
  onChange: ((position: Point | null) => void) | undefined;
  /** The element that moves (pill wrapper or panel): measured after every render. */
  box: RefObject<HTMLElement | null>;
  collapsed: boolean;
}) => {
  const [pos, setPos] = useState<Point | null>(position ?? null);
  const [dragging, setDragging] = useState(false);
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
      const clamped = clampPosition(current, size, viewport());
      if (clamped.x !== current.x || clamped.y !== current.y) setPos(clamped);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [enabled]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    suppressClick.current = false;
    const element = box.current;
    if (!enabled || !element || event.button !== 0 || isControl(event.target)) {
      // A press on the handle itself (pill, lens) is ours even when we do not drag.
      return;
    }
    event.stopPropagation();
    const { origin, size } = measure(element);
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin,
      size,
      moved: false,
      last: posRef.current ?? origin,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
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
    current.last = clampPosition(
      { x: current.origin.x + dx, y: current.origin.y + dy },
      current.size,
      viewport(),
    );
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

  return {
    position: enabled ? pos : null,
    dragging,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
    onNudgeKey,
    consumeDragClick,
    reset: () => commit(null),
  };
};
