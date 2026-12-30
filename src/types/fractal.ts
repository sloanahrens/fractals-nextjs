// Core fractal types and interfaces

export interface ComplexNumber {
  real: number;
  imaginary: number;
}

export interface FractalBounds {
  minReal: number;
  maxReal: number;
  minImaginary: number;
  maxImaginary: number;
}

/**
 * What one point's orbit did, in words the colour does not carry: the Math
 * card's probe (`src/lib/mathProbe.ts`) shows this for the point under the
 * pointer, while `iterations` returns only the one number the renderer paints.
 */
export interface EscapeInfo {
  /** Steps the orbit ran, whole: `iterations(point, max, false)` for an escape-time set. */
  steps: number;
  /**
   * Whether the orbit ended within the cap — it left the escape radius, or
   * reached the formula's destination (Newton's root). False means it ran the
   * whole cap.
   */
  escaped: boolean;
  /** Outcome reached for a kind with several (Newton's root, numbered from 0); absent when none. */
  root?: number;
  /**
   * True when an orbit that can end two ways settled (Nova's steps under the
   * tolerance); absent or false when it left. Kinds ending one way omit it.
   */
  settled?: boolean;
}

/**
 * One fractal formula as the renderer sees it: the iteration count for a point.
 * Which point the formula iterates from, what it does and its parameters are
 * the kind's business; the renderer only walks pixels, so a second fractal is
 * this interface plus a registry entry with no change to the loop.
 */
export interface FractalKind {
  /** Identifier the registry looks a kind up by */
  id: string;
  /** Iterations before the point escapes, or the cap; `smooth` returns the fractional count. */
  iterations(
    point: ComplexNumber,
    maxIterations: number,
    smooth: boolean,
  ): number;
  /**
   * What the orbit did over the whole cap (`maxIterations`), for a caller
   * wanting more than the one number colour is made of. Optional because the
   * renderer never asks: `escapeInfoFor` (`src/lib/mathProbe.ts`) reads a kind
   * without it off its count alone. Every shipped kind has one.
   */
  escapeInfo?(point: ComplexNumber, maxIterations: number): EscapeInfo;
  /**
   * The points the orbit visits, in order from the kind's start, for the Math
   * card's orbit plot. An orbit that ends — left the escape radius, or reached
   * the formula's destination (Newton's root) — ends on the point that ended
   * it; one still going after `maxSteps` stops there. Optional like
   * `escapeInfo`: `orbitFor` (`src/lib/mathProbe.ts`) answers `[point]` for a
   * kind without it. Every shipped kind has one.
   */
  orbit?(point: ComplexNumber, maxSteps: number): ComplexNumber[];
  /**
   * Least distance from a trap shape to any point the orbit lands on, the
   * start excluded, over at most `maxIterations` steps, for orbit-trap
   * colouring (`src/lib/orbitTrap.ts`). Optional like `escapeInfo`: the
   * renderer calls `trapDistanceFor`, which walks `orbit` for a kind without
   * it. The escape-time kinds ship an allocation-free running-minimum loop
   * agreeing with that walk to 1e-9; nothing to measure answers Infinity.
   */
  trapDistance?(
    point: ComplexNumber,
    maxIterations: number,
    trap: TrapShape,
  ): number;
}

/** Shapes an orbit can be coloured by closest approach to: point, line, circle, each fixed in the plane. */
export type TrapShape = "point" | "line" | "circle";

/**
 * How a picture is coloured beyond its scheme: the palette walk from black to
 * its end, moved without changing the counts. `reverse` walks it the other way
 * and `shift` starts elsewhere round; both are colour only, so counts can be
 * recoloured without counting again. Absent, `false` and `0` are the scheme as
 * drawn before this existed.
 */
export interface ColorOptions {
  /** Walk the palette backwards: a count that sat at `t` sits at `1 - t`. */
  reverse?: boolean;
  /** How far round the palette the walk starts, a fraction of a turn: `t + shift` mod 1. */
  shift?: number;
}

export interface FractalConfig {
  bounds: FractalBounds;
  maxIterations: number;
  width: number;
  height: number;
  colorScheme: ColorScheme;
  /** Reverse and shift of the scheme, or nothing for the scheme as it is. */
  colorOptions?: ColorOptions;
  /** Colour by closest approach to this shape rather than count; absent is the plain picture. */
  trap?: TrapShape;
}

export interface ColorRGB {
  r: number;
  g: number;
  b: number;
}

export type ColorScheme =
  | "classic"
  | "fire"
  | "ocean"
  | "rainbow"
  | "grayscale";

export interface ZoomState {
  centerX: number;
  centerY: number;
  scale: number;
}

export interface PanState {
  isDragging: boolean;
  lastX: number;
  lastY: number;
}
