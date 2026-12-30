import type { ComplexNumber, FractalKind } from "../types/fractal";
import {
  escapeTimeIterations,
  escapeTimeOrbit,
  escapeTimeTrap,
} from "./mandelbrot";

/** A Julia constant with the label a picker shows for it. */
export interface JuliaConstant {
  /** Display text for the constant, e.g. in a picker */
  name: string;
  /** The constant c the orbit adds at every step */
  constant: ComplexNumber;
}

/**
 * Named Julia constants a picker can offer; each draws a connected Julia set
 * with recognisable structure.
 */
export const JULIA_CONSTANTS: readonly JuliaConstant[] = [
  { name: "Classic", constant: { real: -0.8, imaginary: 0.156 } },
  { name: "Dendrite", constant: { real: 0, imaginary: 1 } },
  { name: "Douady rabbit", constant: { real: -0.123, imaginary: 0.745 } },
  { name: "Siegel disk", constant: { real: -0.391, imaginary: -0.587 } },
];

/**
 * The prefix that turns the two parts of a point into a constant's name. The
 * page, a saved view and a link each hold a constant as a string; this is the
 * second spelling -- the named constants keep their names exactly -- so a
 * constant can be any point without changing what a constant is stored as.
 */
export const CUSTOM_CONSTANT_PREFIX = "custom:";

/**
 * How far from zero either part of a custom constant may sit, inclusive: the
 * named constants and every point of the Mandelbrot set (the map of Julia
 * constants) lie within this box about the origin, and the bound also keeps a
 * name short enough to be one.
 */
const CONSTANT_LIMIT = 2;

/** Decimal places a custom constant's parts are written with. */
const CONSTANT_DECIMALS = 6;

/**
 * The longest name {@link parseJuliaConstant} will read: this build writes at
 * most 26 characters (prefix, a sign and six decimals per part); past this a
 * string is not a name, and only a link or a stored view sends one that long.
 */
export const MAX_CUSTOM_CONSTANT_LENGTH = 40;

/** One part of a custom name: a decimal, optionally signed, no exponent. */
const CONSTANT_PART_PATTERN = "-?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";

/**
 * A custom name, whole: the prefix, a part, a comma, a part. The anchors make
 * `custom:0.5,0.5x` no name rather than the point at the front of it, and the
 * prefix is built in so the two spellings cannot drift.
 */
const CUSTOM_CONSTANT_PATTERN = new RegExp(
  `^${CUSTOM_CONSTANT_PREFIX}(${CONSTANT_PART_PATTERN}),(${CONSTANT_PART_PATTERN})$`,
);

/** Whether a part is a number a name may carry. */
function inConstantRange(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= CONSTANT_LIMIT;
}

/**
 * One part of a custom constant as its name writes it, or null outside the
 * range. Written with {@link CONSTANT_DECIMALS} places, rounding to the
 * nearest millionth rather than truncating; trailing zeros come off and the
 * result is never an exponent.
 */
function constantPartText(value: number): string | null {
  if (!inConstantRange(value)) return null;

  return value
    .toFixed(CONSTANT_DECIMALS)
    .replace(/0+$/, "")
    .replace(/\.$/, "");
}

/**
 * The name for a point of the plane, or null when the point has none: the one
 * way this build writes a constant outside the four named ones. The result
 * either reads back as the same point or is nothing to write.
 *
 * @param real - Real part of the point
 * @param imaginary - Imaginary part of the point
 * @returns The name, or null when the point is not one a name may carry
 */
export function customConstantName(
  real: number,
  imaginary: number,
): string | null {
  const realText = constantPartText(real);
  const imaginaryText = constantPartText(imaginary);

  if (realText === null || imaginaryText === null) return null;

  return `${CUSTOM_CONSTANT_PREFIX}${realText},${imaginaryText}`;
}

/**
 * The point a custom name stands for, or null when the string is not one: the
 * prefix is lower case, the length is bounded, both parts are in range, and
 * the pattern is anchored, so `custom:0.5,0.5x` is no name.
 */
function customConstantIn(value: string): ComplexNumber | null {
  if (value.length > MAX_CUSTOM_CONSTANT_LENGTH) return null;

  const parts = CUSTOM_CONSTANT_PATTERN.exec(value);
  if (parts === null) return null;

  const real = Number(parts[1]);
  const imaginary = Number(parts[2]);

  if (!inConstantRange(real) || !inConstantRange(imaginary)) return null;

  return { real, imaginary };
}

/**
 * The point a Julia constant name stands for, or null: the one place that says
 * what a name may be (one of the four, or a custom spelling). Nothing is
 * guessed or half read, so each caller falls back its own way -- the renderer
 * to the first named constant, the link reader to dropping the field.
 *
 * @param value - The name to read, from anywhere: the page's state, a saved
 *   view, a link
 * @returns The constant it names, or null when it names none
 */
export function parseJuliaConstant(
  value: string | null | undefined,
): ComplexNumber | null {
  if (typeof value !== "string") return null;

  const named = JULIA_CONSTANTS.find((constant) => constant.name === value);
  if (named !== undefined) return named.constant;

  return customConstantIn(value);
}

/**
 * Whether a string names a constant this build draws; narrowing, so a caller
 * that has asked it may go on holding the name as a string.
 *
 * @param value - The name to judge
 * @returns True for a named constant, or for a well-formed custom one
 */
export function isJuliaConstantName(
  value: string | null | undefined,
): value is string {
  return parseJuliaConstant(value) !== null;
}

/**
 * The Julia set for one constant, as a {@link FractalKind}: the Mandelbrot
 * orbit with the point and the constant the other way round -- z starts at the
 * pixel, and the constant is this kind's. All after that first step (test,
 * counting, smoothing) is the shared orbit, so the two kinds colour alike.
 * The id is "julia" for every constant.
 * @param constant - The c to iterate each point against
 * @returns The kind for that constant
 */
export function createJuliaKind(constant: ComplexNumber): FractalKind {
  return {
    id: "julia",
    iterations(point, maxIterations, smooth) {
      return escapeTimeIterations(point, constant, maxIterations, smooth);
    },
    escapeInfo(point, maxIterations) {
      const steps = escapeTimeIterations(
        point,
        constant,
        maxIterations,
        false,
      );

      return { steps, escaped: steps < maxIterations };
    },
    orbit(point, maxSteps) {
      // A Julia orbit starts at the pixel and adds this constant, which is the
      // Mandelbrot walk with the two roles swapped.
      return escapeTimeOrbit(point, constant, maxSteps);
    },
    trapDistance(point, maxIterations, trap) {
      return escapeTimeTrap(point, constant, maxIterations, trap);
    },
  };
}
