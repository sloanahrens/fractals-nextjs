import { describe, expect, it } from "vitest";

import type { FractalKind } from "../../types/fractal";
import {
  DEAD_SHARE,
  type Heading,
  LIVELY_SHARE,
  ZOOM_PER_KEY,
  nextKeyView,
} from "../flightPath";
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
const MAX_MOVE = (1 - 1 / ZOOM_PER_KEY) / 2;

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
    // A null ends the flight early; every key it did get must hold, and seed 1 gets at least 8.
    const rng = createRng(1);
    let current: WanderView = defaultViewFor("mandelbrot");
    let heading: Heading = { x: 0.6, y: 0.8 };
    let frames = 0;

    for (let frame = 0; frame < 20; frame++) {
      const next = nextKeyView(current, heading, mandelbrotKind, rng);

      if (next === null) break;

      expect(liesInside(next.view, current)).toBe(true);
      expect(next.view.zoom).toBeCloseTo(current.zoom * ZOOM_PER_KEY, 9);
      expect(Math.hypot(next.heading.x, next.heading.y)).toBeCloseTo(1, 9);
      current = next.view;
      heading = next.heading;
      frames += 1;
    }

    expect(frames).toBeGreaterThanOrEqual(8);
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

  // A scripted measure that records each view it scores and asks `shares` for
  // the share of the candidate at that index.
  function scripted(shares: (index: number) => number) {
    const measured: WanderView[] = [];
    const measure = (view: WanderView) => {
      measured.push(view);
      return shares(measured.length - 1);
    };
    return { measured, measure };
  }

  function expectMovedAlong(view: WanderView, heading: Heading | undefined) {
    expect(heading?.x).toBeCloseTo(view.centerX / (MAX_MOVE * BASE_WIDTH), 9);
    expect(heading?.y).toBeCloseTo(view.centerY / (MAX_MOVE * BASE_HEIGHT), 9);
  }

  it("takes the second measured candidate when it is lively, measuring no third", () => {
    const { measured, measure } = scripted((i) =>
      i === 0 ? 0.8 : i === 1 ? 0.5 : 0.1,
    );
    const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(1), measure);

    expect(measured).toHaveLength(2);
    expect(next?.view).toEqual(measured[1]);
    expectMovedAlong(measured[1], next?.heading);
  });

  it("takes a first candidate whose share is exactly LIVELY_SHARE at once", () => {
    const { measured, measure } = scripted(() => LIVELY_SHARE);
    const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(1), measure);

    expect(measured).toHaveLength(1);
    expect(next?.view).toEqual(measured[0]);
  });

  it("returns the lowest-share measured candidate when none is lively", () => {
    const { measured, measure } = scripted((i) =>
      i === 6 ? 0.7 : 0.8 + (i % 3) * 0.01,
    );
    const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(1), measure);

    expect(measured).toHaveLength(16);
    expect(next?.view).toEqual(measured[6]);
    expectMovedAlong(measured[6], next?.heading);
  });

  it("returns the earliest candidate on a tie for the lowest share", () => {
    const { measured, measure } = scripted((i) =>
      i === 4 || i === 9 ? 0.7 : 0.8,
    );
    const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(1), measure);

    expect(measured).toHaveLength(16);
    expect(next?.view).toEqual(measured[4]);
  });

  it("returns the lowest-share candidate when its share is exactly DEAD_SHARE", () => {
    const { measured, measure } = scripted((i) =>
      i === 5 ? DEAD_SHARE : 0.95,
    );
    const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(1), measure);

    expect(measured).toHaveLength(16);
    expect(next?.view).toEqual(measured[5]);
  });

  it("returns null after measuring 16 candidates when every share is above DEAD_SHARE", () => {
    const { measured, measure } = scripted(() => DEAD_SHARE + 0.05);
    const next = nextKeyView(ORIGIN, RIGHT, everywhere, createRng(1), measure);

    expect(next).toBeNull();
    expect(measured).toHaveLength(16);
  });
});
