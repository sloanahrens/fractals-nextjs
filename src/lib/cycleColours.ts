/**
 * Cycling the palette: the calm animation that only recolours.
 *
 * A count does not change as the palette moves, so a cycle step is `recolour`
 * (`fractalRenderer.ts`) and nothing else: no orbit is computed, the cost is
 * the same however deep the view is, and it can never start a render. The
 * arithmetic and hold decisions live here so a Node suite can drive them; the
 * clock, frame request and repaint are the page's. The shift is read with the
 * same {@link normalizeShift} the controls and the link codec use.
 */
import { normalizeShift } from "./paletteControls";

/** The ids the Speed select offers. */
export type CycleSpeedId = "slow" | "medium" | "fast";

/** One of the speeds the Speed select offers. */
export interface CycleSpeed {
  id: CycleSpeedId;
  /** What the select says, loop length included. */
  label: string;
  /** Time for a whole turn of the palette, in milliseconds. */
  loopMs: number;
}

/**
 * The speeds offered, slowest first. A minute is the default so a wallpaper
 * moves too slowly to watch; the faster two show what the animation does.
 */
export const CYCLE_SPEEDS: CycleSpeed[] = [
  { id: "slow", label: "Slow (60 s per loop)", loopMs: 60_000 },
  { id: "medium", label: "Medium (25 s per loop)", loopMs: 25_000 },
  { id: "fast", label: "Fast (10 s per loop)", loopMs: 10_000 },
];

/** The speed a visit starts on. */
export const DEFAULT_CYCLE_SPEED: CycleSpeedId = "slow";

/**
 * A speed by its id, falling back to the slowest for an unknown id so the
 * select always has a selection (the rule `exportShapeFor` and
 * `resolveFractalKind` follow).
 */
export function cycleSpeedFor(id: string): CycleSpeed {
  return CYCLE_SPEEDS.find((speed) => speed.id === id) ?? CYCLE_SPEEDS[0];
}

/**
 * The least time between two repaints: twenty a second (50 ms). The gap exists
 * because painting every frame asks for more than the browser can finish:
 * frames arrive about sixty times a second and a large-canvas repaint takes
 * tens of milliseconds. Advancing by elapsed time means skipping frames only
 * makes the motion choppier.
 */
export const CYCLE_MIN_PAINT_GAP_MS = 50;

/**
 * Where the palette has reached after `elapsedMs` at a loop of `loopMs`,
 * starting at `startShift`, as a fraction of a turn in [0, 1).
 *
 * Advanced by elapsed time, not frames, so a slow device cycles at the same
 * speed; a whole turn is the same as none. Zero, negative or non-finite
 * elapsed, or a loop that is not a positive length, leaves the palette at
 * `startShift`.
 */
export function cycleShift(
  startShift: number,
  elapsedMs: number,
  loopMs: number,
): number {
  const start = normalizeShift(startShift);

  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return start;
  if (!Number.isFinite(loopMs) || loopMs <= 0) return start;

  const advanced = start + elapsedMs / loopMs;

  // Modulo a whole turn by hand: `%` keeps the sign of its left operand, and
  // the mapping reads shifts unsigned.
  return advanced - Math.floor(advanced);
}

/**
 * Whether enough time has passed since the last repaint. `last` is 0 before
 * the first repaint, so the first frame always paints. A non-finite `now` or
 * `last` is never a moment to paint from; a non-finite gap holds nothing back.
 */
export function shouldPaint(
  now: number,
  last: number,
  minGapMs: number,
): boolean {
  if (!Number.isFinite(now) || !Number.isFinite(last)) return false;
  if (!Number.isFinite(minGapMs)) return true;

  return now - last >= minGapMs;
}

/** What the page knows about itself, as the animation's hold rules read it. */
export interface CycleConditions {
  /** The tab is offscreen: nobody is watching, and timers are throttled. */
  tabHidden: boolean;
  /** A render is in flight, so the counts a repaint needs are gone. */
  rendering: boolean;
  /** A pointer is mid-gesture on the picture — drag, pinch or wheel. */
  gesturing: boolean;
  /** The Shift slider is being dragged: the palette is the visitor's. */
  draggingShift: boolean;
  /** The Help overlay is up over the picture. */
  helpOpen: boolean;
  /** A Tour is playing, with a crossfade of its own. */
  tourPlaying: boolean;
  /** The reader has asked for less motion. */
  reducedMotion: boolean;
}

/**
 * Whether the animation must hold where it is: hidden tab, an in-flight render
 * with no counts, a gesture or dragged slider the visitor is driving, the Help
 * overlay, a Tour crossfade, or reduced motion. A gesture or dragged slider
 * holds because two things painting the same canvas fight. The hold is a
 * pause, not a stop, so resuming costs no part of the loop.
 */
export function cyclePaused(conditions: CycleConditions): boolean {
  return (
    conditions.tabHidden ||
    conditions.rendering ||
    conditions.gesturing ||
    conditions.draggingShift ||
    conditions.helpOpen ||
    conditions.tourPlaying ||
    conditions.reducedMotion
  );
}
