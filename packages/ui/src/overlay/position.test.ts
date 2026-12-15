import { describe, expect, it } from 'vitest';
import {
  clampPosition,
  cornerOf,
  drawnSize,
  EDGE_MARGIN,
  keepAnchored,
  NUDGE_STEP,
  NUDGE_STEP_LARGE,
  nudgeOffset,
  parsePosition,
  parseSize,
  RESIZE_FLOOR,
  resizeRect,
  tooSmall,
} from './position';

const viewport = { width: 1280, height: 800 };
const pill = { width: 48, height: 48 };
const panel = { width: 576, height: 420 };

describe('clampPosition', () => {
  it('keeps the box 8px inside every edge', () => {
    expect(clampPosition({ x: -50, y: -10 }, pill, viewport)).toEqual({ x: EDGE_MARGIN, y: EDGE_MARGIN });
    expect(clampPosition({ x: 5000, y: 5000 }, pill, viewport)).toEqual({
      x: 1280 - 48 - EDGE_MARGIN,
      y: 800 - 48 - EDGE_MARGIN,
    });
    expect(clampPosition({ x: 300.4, y: 200.6 }, pill, viewport)).toEqual({ x: 300, y: 201 });
  });

  it('pins a box larger than the viewport to the top-left margin (the header stays reachable)', () => {
    expect(clampPosition({ x: 400, y: 400 }, panel, { width: 500, height: 300 })).toEqual({
      x: EDGE_MARGIN,
      y: EDGE_MARGIN,
    });
  });
});

describe('keepAnchored', () => {
  it('expands a pill parked bottom-right up and to the left, and collapses back to the same spot', () => {
    const parked = { x: 1100, y: 700 };
    const expanded = keepAnchored(parked, pill, panel, viewport);
    expect(expanded).toEqual({ x: 1100 + 48 - 576, y: 700 + 48 - 420 });
    expect(keepAnchored(expanded, panel, pill, viewport)).toEqual(parked);
  });

  it('shrinks back on the corner it grew from, even when the big box crossed the middle', () => {
    const parked = { x: 800, y: 380 }; // bottom-right quarter, just below the middle
    const corner = cornerOf(parked, pill, viewport);
    const expanded = keepAnchored(parked, pill, panel, viewport, corner);
    expect(cornerOf(expanded, panel, viewport).bottom).toBe(false); // its center is now in the top half
    expect(keepAnchored(expanded, panel, pill, viewport, corner)).toEqual(parked);
  });

  it('keeps the top-left corner of a box parked top-left', () => {
    expect(keepAnchored({ x: 40, y: 30 }, pill, panel, viewport)).toEqual({ x: 40, y: 30 });
  });

  it('clamps when the new size would leave the viewport', () => {
    // A short window: growing upwards from the bottom would cross the top edge.
    expect(keepAnchored({ x: 1100, y: 340 }, pill, panel, { width: 1280, height: 400 })).toEqual({
      x: 1100 + 48 - 576,
      y: EDGE_MARGIN,
    });
  });
});

describe('nudgeOffset', () => {
  it('maps arrow keys to small steps, Shift to large steps, anything else to null', () => {
    expect(nudgeOffset('ArrowLeft', false)).toEqual({ x: -NUDGE_STEP, y: 0 });
    expect(nudgeOffset('ArrowDown', true)).toEqual({ x: 0, y: NUDGE_STEP_LARGE });
    expect(nudgeOffset('ArrowUp', false)).toEqual({ x: 0, y: -NUDGE_STEP });
    expect(nudgeOffset('ArrowRight', true)).toEqual({ x: NUDGE_STEP_LARGE, y: 0 });
    expect(nudgeOffset('Enter', false)).toBeNull();
  });
});

describe('parsePosition', () => {
  it('accepts finite coordinates and rejects anything else (untrusted storage)', () => {
    expect(parsePosition({ x: 10.2, y: 20 })).toEqual({ x: 10, y: 20 });
    for (const bad of [null, undefined, 'x', 3, { x: 1 }, { x: '1', y: 2 }, { x: Number.NaN, y: 1 }]) {
      expect(parsePosition(bad)).toBeNull();
    }
  });
});

describe('resizeRect', () => {
  const at = { x: 300, y: 200 };

  it('moves only the dragged edges: east and south grow, the top-left corner stays', () => {
    expect(resizeRect(at, panel, 'se', 100, 50, viewport)).toEqual({ ...at, width: 676, height: 470 });
    expect(resizeRect(at, panel, 'e', 100, 50, viewport)).toEqual({ ...at, width: 676, height: 420 });
    expect(resizeRect(at, panel, 's', 100, 50, viewport)).toEqual({ ...at, width: 576, height: 470 });
  });

  it('west and north move the box with the edge, the opposite edges stay put', () => {
    expect(resizeRect(at, panel, 'nw', -100, -50, viewport)).toEqual({
      x: 200,
      y: 150,
      width: 676,
      height: 470,
    });
    expect(resizeRect(at, panel, 'ne', 40, 30, viewport)).toEqual({
      x: 300,
      y: 230,
      width: 616,
      height: 390,
    });
  });

  it('stops every dragged edge 8 px inside the viewport', () => {
    expect(resizeRect(at, panel, 'nw', -5000, -5000, viewport)).toEqual({
      x: EDGE_MARGIN,
      y: EDGE_MARGIN,
      width: 300 + 576 - EDGE_MARGIN,
      height: 200 + 420 - EDGE_MARGIN,
    });
    const grown = resizeRect(at, panel, 'se', 5000, 5000, viewport);
    expect(grown.x + grown.width).toBe(viewport.width - EDGE_MARGIN);
    expect(grown.y + grown.height).toBe(viewport.height - EDGE_MARGIN);
  });

  it('never draws a box under the floor, from either side', () => {
    expect(resizeRect(at, panel, 'se', -5000, -5000, viewport)).toEqual({ ...at, ...RESIZE_FLOOR });
    expect(resizeRect(at, panel, 'nw', 5000, 5000, viewport)).toEqual({
      x: 300 + 576 - RESIZE_FLOOR.width,
      y: 200 + 420 - RESIZE_FLOOR.height,
      ...RESIZE_FLOOR,
    });
  });

  it('rounds to whole pixels', () => {
    expect(resizeRect(at, panel, 'e', 10.6, 0, viewport).width).toBe(587);
  });
});

describe('drawnSize / tooSmall / parseSize', () => {
  const box = { width: 300, height: 120 };

  it('a resize sets only the sides it dragged and keeps the others', () => {
    expect(drawnSize(null, box, 'e')).toEqual({ width: 300 });
    expect(drawnSize(null, box, 'n')).toEqual({ height: 120 });
    expect(drawnSize(null, box, 'sw')).toEqual({ width: 300, height: 120 });
    expect(drawnSize({ width: 500, height: 400 }, box, 'w')).toEqual({ width: 300, height: 400 });
  });

  it('a drawn side under 240 px wide or 150 px tall is too small; an unset side never is', () => {
    expect(tooSmall({ width: 239, height: 400 })).toBe(true);
    expect(tooSmall({ width: 400, height: 149 })).toBe(true);
    expect(tooSmall({ height: 149 })).toBe(true);
    expect(tooSmall({ width: 240, height: 150 })).toBe(false);
    expect(tooSmall({ width: 300 })).toBe(false); // e.g. the short idle panel, widened
    expect(tooSmall({})).toBe(false);
  });

  it('accepts a stored usable size, one side or both (rounded), and rejects anything else', () => {
    expect(parseSize({ width: 480.4, height: 300.6 })).toEqual({ width: 480, height: 301 });
    expect(parseSize({ width: 480 })).toEqual({ width: 480 });
    expect(parseSize({ height: 300 })).toEqual({ height: 300 });
    for (const bad of [
      null,
      'x',
      {},
      { width: 480, height: 'tall' },
      { width: '480', height: 300 },
      { width: Number.POSITIVE_INFINITY, height: 300 },
      { width: 480, height: Number.NaN },
      { width: 100, height: 300 },
    ]) {
      expect(parseSize(bad)).toBeNull();
    }
  });
});
