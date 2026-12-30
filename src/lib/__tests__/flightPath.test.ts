import { describe, expect, it } from "vitest";

import type { FractalKind } from "../../types/fractal";
import { type Heading, ZOOM_PER_KEY, nextKeyView } from "../flightPath";
import { defaultViewFor } from "../fractalTypes";
import {
  BASE_HEIGHT,
  BASE_WIDTH,
  MAX_ZOOM,
  mandelbrotKind,
} from "../mandelbrot";
import { type WanderView, createRng } from "../wander";

const EPSILON = 1e-9;
const RIGHT: Heading = { x: 1, y: 0 };
// From RIGHT, a heading's x is the cosine of its turn, so this bounds a 30-degree turn.
const COS_30 = Math.cos(Math.PI / 6);
const ORIGIN: WanderView = { centerX: 0, centerY: 0, zoom: 1 };

// Counts vary across every view, so every view is interesting.
const everywhere: FractalKind = {
  id: "everywhere",
  iterations: (point) => Math.floor(point.real * 1000),
};

// Interesting only left of about zero: four sampled columns of a view one
// ZOOM_PER_KEY deeper sit past 0.978 left of center; with the flat 0, five counts.
const EDGE = -0.978;
const leftOnly: FractalKind = {
  id: "left-only",
  iterations: (point) =>
    point.real < EDGE ? 1 + Math.floor((EDGE - point.real) * 1000) : 0,
};

/** Whether `next` lies wholly inside `current` on both axes. */
function liesInside(next: WanderView, current: WanderView): boolean {
  const reachX = Math.abs(next.centerX - current.centerX);
  const reachY = Math.abs(next.centerY - current.centerY);
  const halfW = BASE_WIDTH / (2 * current.zoom);
  const halfH = BASE_HEIGHT / (2 * current.zoom);

  return (
    reachX + BASE_WIDTH / (2 * next.zoom) <= halfW + EPSILON &&
    reachY + BASE_HEIGHT / (2 * next.zoom) <= halfH + EPSILON
  );
}

describe("nextKeyView", () => {
  it("moves each key frame inside the one before, ZOOM_PER_KEY times deeper, with a unit heading", () => {
    // Seed 1 reaches all 20 frames; most seeds stall where every candidate is flat.
    const rng = createRng(1);
    let current: WanderView = defaultViewFor("mandelbrot");
    let heading: Heading = { x: 0.6, y: 0.8 };

    for (let frame = 0; frame < 20; frame++) {
      const next = nextKeyView(current, heading, mandelbrotKind, rng);

      expect(next).not.toBeNull();
      if (next === null) return;

      expect(liesInside(next.view, current)).toBe(true);
      expect(next.view.zoom).toBeCloseTo(current.zoom * ZOOM_PER_KEY, 9);
      expect(Math.hypot(next.heading.x, next.heading.y)).toBeCloseTo(1, 9);
      current = next.view;
      heading = next.heading;
    }
  });

  it("turns the heading by at most 30 degrees when a small turn is interesting", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(seed));

      expect(next).not.toBeNull();
      if (next === null) return;

      expect(next.heading.x).toBeGreaterThanOrEqual(COS_30 - EPSILON);
    }
  });

  it("tries any direction when no small turn is interesting, and moves the center that way", () => {
    // Every small turn from heading right moves the center right, where this kind is flat.
    const next = nextKeyView(ORIGIN, RIGHT, leftOnly, createRng(1));

    expect(next).not.toBeNull();
    if (next === null) return;

    expect(next.view.centerX).toBeLessThan(0);
    expect(next.heading.x).toBeLessThan(COS_30);
  });

  it("returns null when the next zoom would pass MAX_ZOOM", () => {
    const deepest: WanderView = { centerX: 0, centerY: 0, zoom: MAX_ZOOM };

    expect(nextKeyView(deepest, RIGHT, everywhere, createRng(1))).toBeNull();
  });

  it("returns null for a kind whose views are all flat, after at most 16 candidates", () => {
    let samples = 0;
    const flat: FractalKind = {
      id: "flat",
      iterations: () => {
        samples += 1;
        return 5;
      },
    };

    expect(nextKeyView(ORIGIN, RIGHT, flat, createRng(1))).toBeNull();
    expect(samples).toBeGreaterThan(0);
    expect(samples).toBeLessThanOrEqual(16 * 16 * 12);
  });
});
