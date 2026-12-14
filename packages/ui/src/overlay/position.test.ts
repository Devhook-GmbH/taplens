import { describe, expect, it } from 'vitest';
import {
  clampPosition,
  cornerOf,
  EDGE_MARGIN,
  keepAnchored,
  NUDGE_STEP,
  NUDGE_STEP_LARGE,
  nudgeOffset,
  parsePosition,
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
