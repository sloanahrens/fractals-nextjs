import type { FractalKind } from "../types/fractal";
import { MAX_ZOOM, calculateZoomBounds } from "./mandelbrot";
import {
  type Rng,
  type WanderView,
  commonShare,
  isInteresting,
} from "./wander";

/** How much deeper each key frame is than the one before it. */
export const ZOOM_PER_KEY = 1.15;

/** A candidate whose most common count covers at most this share is taken at once. */
export const LIVELY_SHARE = 0.6;

/** When none is lively, the least common candidate is taken only up to this share. */
export const DEAD_SHARE = 0.9;

/** A unit vector in view fractions: `x` of the view's width, `y` of its height. */
export interface Heading {
  x: number;
  y: number;
}

// 30 degrees either way, in radians.
const MAX_TURN = (30 * Math.PI) / 180;

// The center's reach along the heading, as a share of the view: at this reach
// the next view's edges stay inside the current view's.
const MAX_MOVE = (1 - 1 / ZOOM_PER_KEY) / 2;

// The small-turn pass comes first; any-direction runs only if it finds nothing.
const CANDIDATES_PER_PASS = 8;

/** Turn a unit heading by an angle in radians. */
function rotate(heading: Heading, angle: number): Heading {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return {
    x: heading.x * cos - heading.y * sin,
    y: heading.x * sin + heading.y * cos,
  };
}

/**
 * The next key frame of a flight: a view ZOOM_PER_KEY times deeper, wholly
 * inside the current one, and worth looking at.
 *
 * Candidates are tried in order — eight small turns, then eight in any
 * direction — and only one that passes isInteresting is measured. The first
 * candidate whose measured share is at most LIVELY_SHARE wins at once. If none
 * is that lively, the measured candidate with the lowest share (the earliest on
 * a tie) is returned when its share is at most DEAD_SHARE; otherwise there is
 * no next key frame. The returned heading is the one that candidate moved
 * along. Turns are in view fractions, not on screen angles.
 * @param current - View the flight stands on
 * @param heading - Direction the flight is heading, a unit vector in view fractions
 * @param kind - Fractal the view is drawn with, and what is sampled to judge a candidate
 * @param rng - Source of randomness; injected so a flight is reproducible
 * @param measure - Scores an interesting candidate; lower is livelier. Defaults to commonShare
 * @returns The next key frame and its heading, or null when the next zoom would pass MAX_ZOOM or no candidate is lively enough
 */
export function nextKeyView(
  current: WanderView,
  heading: Heading,
  kind: FractalKind,
  rng: Rng,
  measure: (view: WanderView, kind: FractalKind) => number = commonShare,
): { view: WanderView; heading: Heading } | null {
  const zoom = current.zoom * ZOOM_PER_KEY;

  if (zoom > MAX_ZOOM) {
    return null;
  }

  const bounds = calculateZoomBounds(
    current.centerX,
    current.centerY,
    current.zoom,
  );
  const width = bounds.maxReal - bounds.minReal;
  const height = bounds.maxImaginary - bounds.minImaginary;
  let best: { view: WanderView; heading: Heading; share: number } | null = null;

  for (let candidate = 0; candidate < 2 * CANDIDATES_PER_PASS; candidate++) {
    const angle =
      candidate < CANDIDATES_PER_PASS
        ? (2 * rng() - 1) * MAX_TURN
        : rng() * 2 * Math.PI;
    const turned = rotate(heading, angle);
    const view: WanderView = {
      centerX: current.centerX + MAX_MOVE * turned.x * width,
      centerY: current.centerY + MAX_MOVE * turned.y * height,
      zoom,
    };

    if (!isInteresting(view, kind)) {
      continue;
    }

    const share = measure(view, kind);

    if (share <= LIVELY_SHARE) {
      return { view, heading: turned };
    }
    if (best === null || share < best.share) {
      best = { view, heading: turned, share };
    }
  }

  if (best !== null && best.share <= DEAD_SHARE) {
    return { view: best.view, heading: best.heading };
  }

  return null;
}
