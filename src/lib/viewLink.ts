/**
 * A view as a link: the explorer's state as a short URL fragment, and back,
 * kept apart from the page so both halves are pure and a round trip runs in Node.
 *
 * The form is a query string without its `#`, version first, then one short key
 * per field in a fixed order:
 *
 *   v=1&f=julia&k=Classic&x=-0.644&y=-0.094&z=2.56&s=fire&i=auto&w=800&h=600
 *
 * `v` is the version, so a link from a build that means something else by these
 * keys is refused rather than half-read. `f` names the fractal, `k` its variant
 * (`fractalVariants` in `fractalTypes.ts` is the list), `x`/`y` the centre, `z`
 * the zoom, `s` the colour scheme, `i` the iteration setting (`auto` or the
 * count) and `w`/`h` the canvas size as a pair. Short keys for pasting into a
 * chat; a fixed order, so one view is one string.
 *
 * Colour travels with `s`: `r=1` when reversed and `o` how far round the palette
 * it starts (`s=fire&r=1&o=0.25`), each written only when it asks for something.
 * `m` names the orbit trap (`orbitTrap.ts`); it is carried like `r` and `o` but
 * is not colour-only (`linkWithoutColour` keeps it), because a trap picture is
 * made of other numbers and a change of `m` is a new render.
 *
 * After the size, `fly` and `sp` carry a flight: the seed, a whole number from
 * 0 to 4294967295, and the speed, a key of `FLIGHT_SPEEDS` (`flightPlayer.ts`).
 * Both halves are written together or neither is.
 *
 * A number is plain decimal digits, at most ten significant, no trailing zeros,
 * never an exponent: the deepest zoom shows 4e-4 of the plane and a coordinate
 * must survive to about 1e-9.
 *
 * Reading trusts nothing: an unknown key is ignored and every value is judged
 * on its own and left out when it fails, so the page keeps its default (the
 * named fractal's own frame for a centre or zoom, see `viewLinkState.ts`).
 * Nothing here throws, even for a truncated fragment or a 600 character paste.
 * Several views in order are a *tour link* (`tourLink.ts`), which writes the
 * same fields under one column per field. {@link decodeTour} is the `#tour`
 * fragment that asks for a wandering tour rather than naming views.
 */

import type { ColorScheme, TrapShape } from "../types/fractal";
import { getAvailableColorSchemes } from "./colorMapping";
import { FLIGHT_SPEEDS, type FlightSpeed } from "./flightPlayer";
import { FRACTAL_TYPES, isVariantValue } from "./fractalTypes";
import {
  ITERATION_STEP,
  MAX_ITERATIONS,
  MIN_ITERATIONS,
  clampZoom,
} from "./mandelbrot";
import { TRAP_SHAPES } from "./orbitTrap";

/**
 * The view the explorer is in, as a link carries it. The field names are the
 * page's own, so wiring this up is a pass field by field, not a translation.
 */
export interface ViewLinkState {
  /** Id of the fractal drawn, from {@link FRACTAL_TYPES} */
  fractalType: string;
  /**
   * The fractal's variant (`fractalVariants`), written as `k`: for Julia a
   * named constant or custom point (`julia.ts`), for the Multibrot its power,
   * Newton its polynomial, the Magnet its type, the Phoenix its constant.
   * Written only beside a fractal that takes it and can draw the value, since
   * fractal and variant are one choice; a variant for another fractal reads
   * back without it.
   */
  variant?: string;
  /** Real part of the centre of the view */
  centerX: number;
  /** Imaginary part of the centre of the view */
  centerY: number;
  /** Magnification: 1 is the whole base view, 10000 the deepest the app goes */
  zoomLevel: number;
  /** Colour scheme the picture is drawn in */
  colorScheme: ColorScheme;
  /** Whether the scheme is walked backwards (`ColorOptions.reverse`), `r=1` */
  reverse?: boolean;
  /**
   * How far round the palette the colours start, a fraction of a turn
   * (`ColorOptions.shift`). Written as `o` only when not nought.
   */
  shift?: number;
  /**
   * The orbit trap the picture is coloured by, or null for iteration counts.
   * Written as `m` only when it is a shape.
   */
  trap?: TrapShape | null;
  /** Whether the zoom picks the iteration count instead of the slider */
  autoIterationsOn: boolean;
  /**
   * The count the slider is on, in force when {@link autoIterationsOn} is
   * false. An auto view carries no count: the zoom picks one.
   */
  maxIterations?: number;
  /** Canvas width in pixels */
  canvasWidth: number;
  /** Canvas height in pixels */
  canvasHeight: number;
  /** Flight to replay: seed and speed, written as `fly` and `sp` after the size. */
  flight?: { seed: number; speed: FlightSpeed };
}

/** The version this build writes, and the only one it reads. */
export const VIEW_LINK_VERSION = 1;

/**
 * The canvas sizes the resolution buttons offer, as the pairs a link carries.
 * The buttons are the only way the app makes a canvas, so any other pair names
 * a view the app cannot reach.
 */
export const CANVAS_SIZES: readonly { width: number; height: number }[] = [
  { width: 400, height: 300 },
  { width: 800, height: 600 },
  { width: 1200, height: 900 },
];

/**
 * How far from the origin a link may put the centre. Every fractal here is
 * framed within a few units of it and the base view is 4 x 3, so a coordinate
 * outside this box is a link to empty plane.
 */
const COORDINATE_LIMIT = 10;

/** Significant digits a number is written with. */
const SIGNIFICANT_DIGITS = 10;

/**
 * The longest fragment worth reading. Even the busiest state is well under 150
 * characters, so this is a generous bound.
 */
export const MAX_FRAGMENT_LENGTH = 500;

/** What `i` says when the zoom, not the slider, picks the count. */
const AUTO_ITERATIONS = "auto";

/** A number written the way {@link numberText} writes one. */
const NUMBER_PATTERN = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * A number as the format writes it: plain decimal digits, at most ten
 * significant, no trailing zeros and never an exponent.
 *
 * @param value - The number to write
 * @returns Its text, or null when the value is not finite or too small for
 *   plain decimal within JavaScript's 100 places
 */
function numberText(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  if (value === 0) return "0";

  // The most significant digit sits at 10^exponent, so this many places past
  // the point keeps SIGNIFICANT_DIGITS of them.
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const places = Math.max(0, SIGNIFICANT_DIGITS - 1 - exponent);

  let text: string;
  try {
    text = value.toFixed(places);
  } catch {
    // toFixed writes at most 100 places, which is a number below about 1e-91.
    return null;
  }

  // 2.560000000 -> 2.56, 10000.0000000 -> 10000. The integer case keeps its
  // zeros: they are the magnitude. A value that rounds away to nothing
  // (-0.000) is zero at this precision and says so.
  const trimmed = text.includes(".")
    ? text.replace(/0+$/, "").replace(/\.$/, "")
    : text;

  return trimmed === "-0" ? "0" : trimmed;
}

/**
 * The number a link's text stands for, or null when it is not one this format
 * writes. Strict on purpose: `Number` reads `0x10` as 16 and `1e3` as 1000.
 *
 * @param text - The value out of the fragment, or null when the key was absent
 * @returns The number, or null when the text is not one
 */
function numberFrom(text: string | null): number | null {
  if (text === null || !NUMBER_PATTERN.test(text)) return null;

  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** A fractal id this build draws, or null. */
function fractalNamed(id: string | null | undefined): string | null {
  return id != null && FRACTAL_TYPES.some((type) => type.id === id) ? id : null;
}

/**
 * A variant value this build reads, or null. Which fractal it belongs to is not
 * asked here; `viewLinkToUpdates` keeps a value for a fractal that can use it.
 */
function variantNamed(name: string | null | undefined): string | null {
  return FRACTAL_TYPES.some((type) => isVariantValue(type.id, name))
    ? (name ?? null)
    : null;
}

/** A colour scheme this build draws in, or null. */
function schemeNamed(value: string | null | undefined): ColorScheme | null {
  return (
    getAvailableColorSchemes().find((scheme) => scheme.value === value)
      ?.value ?? null
  );
}

/** A centre inside the box a link may name, or null. */
function coordinateOf(value: number | null): number | null {
  return value !== null && Math.abs(value) <= COORDINATE_LIMIT ? value : null;
}

/** A whole flight seed from 0 to 4294967295, or null. */
function seedValue(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) &&
    value >= 0 && value <= 4294967295 ? value : null;
}

/** A flight seed a link's `fly` names, or null. Plain decimal digits only. */
function seedFrom(text: string | null): number | null {
  return text !== null && /^\d+$/.test(text) ? seedValue(Number(text)) : null;
}

/** A flight speed this build flies (`FLIGHT_SPEEDS`), or null. */
function speedFrom(text: unknown): FlightSpeed | null {
  return typeof text === "string" && Object.keys(FLIGHT_SPEEDS).includes(text)
    ? (text as FlightSpeed) : null;
}

/**
 * The trap a link's `m` names, or null when it names none this build reads.
 * Only the exact spellings are traps: no case folding, no padding.
 */
function trapFrom(text: string | null): TrapShape | null {
  return TRAP_SHAPES.find((shape) => shape === text) ?? null;
}

/** How many decimals of a palette shift a link carries. */
const SHIFT_DECIMALS = 2;

/**
 * The shift a link's `o` names, or null when it names none this build reads.
 * Only a number in 0 to 1 is a shift: a whole turn reads as nought, and a value
 * outside the range is left out rather than wrapped.
 */
function shiftFrom(text: string | null): number | null {
  const value = numberFrom(text);
  if (value === null || value < 0 || value > 1) return null;

  return value === 1 ? 0 : value;
}

/**
 * The shift a link writes, or null when it writes none. Two decimals of a turn
 * is enough — a hundredth round a palette is a shade nobody can name — and keeps
 * a link short. A shift rounding to a whole turn (0.999) is the colours of no
 * shift, so none is written. A value outside 0 to 1 is written as its fraction,
 * since the mapping reads every shift modulo a turn (`shiftFrom` reads it back
 * the same way).
 */
function shiftForLink(shift: number | undefined): number | null {
  if (shift === undefined || !Number.isFinite(shift)) return null;

  const places = 10 ** SHIFT_DECIMALS;
  const wrapped = shift - Math.floor(shift);
  const rounded = (Math.round(wrapped * places) % places) / places;

  return rounded === 0 ? null : rounded;
}

/**
 * A zoom inside the explorer's range, or null. Clamped rather than refused: a
 * zoom past either end is still a view of this fractal, as a wheel or drag is.
 */
function zoomOf(value: number | null): number | null {
  return value === null ? null : clampZoom(value);
}

/**
 * An iteration count inside the slider's range, landed on its step, or null.
 * Out of range is refused; off-step is rounded, so a hand-written link still
 * lands on a value the slider can show.
 */
function countOnStep(value: number | null): number | null {
  if (value === null || !Number.isInteger(value)) return null;
  if (value < MIN_ITERATIONS || value > MAX_ITERATIONS) return null;

  const onStep = Math.round(value / ITERATION_STEP) * ITERATION_STEP;

  return Math.min(MAX_ITERATIONS, Math.max(MIN_ITERATIONS, onStep));
}

/**
 * The canvas size a link carries, or null. Width and height are one value: a
 * pair the resolution buttons do not offer is not a size.
 */
function canvasSize(
  width: number | null,
  height: number | null,
): { width: number; height: number } | null {
  if (width === null || height === null) return null;

  return (
    CANVAS_SIZES.find(
      (size) => size.width === width && size.height === height,
    ) ?? null
  );
}

/** Write a number under its key, when the format can carry it. */
function addNumber(
  fields: URLSearchParams,
  key: string,
  value: number | null,
): void {
  const text = value === null ? null : numberText(value);

  if (text !== null) fields.set(key, text);
}

/**
 * The link for a view.
 *
 * A field the format cannot carry is left out, exactly as the decoder leaves
 * out a field it cannot read, so the reader fills in whatever is missing (the
 * page's opening view, or the named fractal's own frame for a centre or a zoom,
 * see `viewLinkState.ts`). The version is always written.
 *
 * @param state - The view to write
 * @returns The fragment's text, beginning `v=1&` and with no leading `#`
 */
export function encodeView(state: ViewLinkState): string {
  const fields = new URLSearchParams();

  // Fixed order because the string is part of the format: one view is one link.
  fields.set("v", String(VIEW_LINK_VERSION));

  const fractal = fractalNamed(state.fractalType);
  if (fractal !== null) fields.set("f", fractal);

  // The variant belongs to the fractal it was chosen with, so it is written
  // only beside a fractal that takes one and can draw it.
  if (fractal !== null && isVariantValue(fractal, state.variant)) {
    fields.set("k", state.variant);
  }

  addNumber(fields, "x", coordinateOf(state.centerX));
  addNumber(fields, "y", coordinateOf(state.centerY));
  addNumber(fields, "z", zoomOf(state.zoomLevel));

  const scheme = schemeNamed(state.colorScheme);
  if (scheme !== null) fields.set("s", scheme);

  // The scheme's own two settings, written between `s` and `i`: they colour
  // the picture without changing what it is made of.
  if (state.reverse) fields.set("r", "1");
  addNumber(fields, "o", shiftForLink(state.shift));
  const trap = trapFrom(state.trap ?? null);
  if (trap !== null) fields.set("m", trap);

  if (state.autoIterationsOn) {
    fields.set("i", AUTO_ITERATIONS);
  } else {
    const count = countOnStep(state.maxIterations ?? null);
    if (count !== null) fields.set("i", String(count));
  }

  const size = canvasSize(state.canvasWidth, state.canvasHeight);
  if (size !== null) {
    addNumber(fields, "w", size.width);
    addNumber(fields, "h", size.height);
  }

  // A flight is a pair: with either half unreadable, neither key is written.
  const flightSeed = seedValue(state.flight?.seed);
  const flightSpeed = speedFrom(state.flight?.speed);
  if (flightSeed !== null && flightSpeed !== null) {
    fields.set("fly", String(flightSeed));
    fields.set("sp", flightSpeed);
  }

  return fields.toString();
}

/** The fragment that is nothing but a request for a tour. */
const TOUR_FRAGMENT = "tour";

/** The fields that colour a picture without changing what it is made of. */
const COLOUR_ONLY_KEYS = ["s", "r", "o"];

/**
 * A link with everything that only colours it left out: the scheme and its two
 * settings. Two links that agree in everything else have the same iteration
 * counts, so the page asks this before repainting from the finished render's
 * counts (`FractalRenderer.recolour`) rather than counting again.
 *
 * @param fragment - The link, with or without its leading `#`
 * @returns The same link without its `s`, `r` and `o` fields, and without a
 *   leading `#`
 */
export function linkWithoutColour(fragment: string): string {
  const text = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  const fields = new URLSearchParams(text);

  for (const key of COLOUR_ONLY_KEYS) fields.delete(key);

  return fields.toString();
}

/**
 * Whether a link asks for a tour to start: the whole fragment is `#tour`, or a
 * link of this version carries `tour=1` beside its view. Neither is something
 * `encodeView` writes, so the address bar returns to following the view.
 * `tour=1` is read only in a link the decoder would read (same version, within
 * {@link MAX_FRAGMENT_LENGTH}); `#tour` opens on the page's default. This is
 * the *wandering* tour; a link naming views to walk is a tour link
 * (`tourLink.ts`), whose columns this function does not read.
 *
 * @param fragment - The link, with or without its leading `#`
 * @returns True when the link asks for a tour; false for anything else,
 *   garbage included
 */
export function decodeTour(fragment: string): boolean {
  if (typeof fragment !== "string") return false;
  if (fragment.length > MAX_FRAGMENT_LENGTH) return false;

  const text = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  if (text === TOUR_FRAGMENT) return true;

  const fields = new URLSearchParams(text);

  return (
    fields.get("v") === String(VIEW_LINK_VERSION) && fields.get("tour") === "1"
  );
}

/**
 * The view a link describes, field by field, with everything unreadable left
 * out.
 *
 * @param fragment - The link, with or without its leading `#`
 * @returns The fields the link carried and this build could read; an empty
 *   object for a fragment that is not a link of this version, including one
 *   past {@link MAX_FRAGMENT_LENGTH}
 */
export function decodeView(fragment: string): Partial<ViewLinkState> {
  const state: Partial<ViewLinkState> = {};

  if (typeof fragment !== "string") return state;
  if (fragment.length > MAX_FRAGMENT_LENGTH) return state;

  // A fragment from a URL bar carries its `#`; a Copy link button's does not.
  const text = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  const fields = new URLSearchParams(text);

  // The version is read first and nothing else without it: a link from a build
  // that means something else by these keys is no view.
  if (fields.get("v") !== String(VIEW_LINK_VERSION)) return state;

  const fractal = fractalNamed(fields.get("f"));
  if (fractal !== null) state.fractalType = fractal;

  // Read on its own, like every value here: a variant without its fractal still
  // names a value this build can draw.
  const variant = variantNamed(fields.get("k"));
  if (variant !== null) state.variant = variant;

  const centerX = coordinateOf(numberFrom(fields.get("x")));
  if (centerX !== null) state.centerX = centerX;

  const centerY = coordinateOf(numberFrom(fields.get("y")));
  if (centerY !== null) state.centerY = centerY;

  const zoom = zoomOf(numberFrom(fields.get("z")));
  if (zoom !== null) state.zoomLevel = zoom;

  const scheme = schemeNamed(fields.get("s"));
  if (scheme !== null) state.colorScheme = scheme;

  // Every field is read on its own: a reversal or a shift without a known
  // scheme still names one, applied to the page's scheme.
  if (fields.get("r") === "1") state.reverse = true;

  const shift = shiftFrom(fields.get("o"));
  if (shift !== null) state.shift = shift;

  const trap = trapFrom(fields.get("m"));
  if (trap !== null) state.trap = trap;

  if (fields.get("i") === AUTO_ITERATIONS) {
    state.autoIterationsOn = true;
  } else {
    const count = countOnStep(numberFrom(fields.get("i")));
    if (count !== null) {
      state.autoIterationsOn = false;
      state.maxIterations = count;
    }
  }

  const size = canvasSize(
    numberFrom(fields.get("w")),
    numberFrom(fields.get("h")),
  );
  if (size !== null) {
    state.canvasWidth = size.width;
    state.canvasHeight = size.height;
  }

  const flightSeed = seedFrom(fields.get("fly"));
  const flightSpeed = speedFrom(fields.get("sp"));
  if (flightSeed !== null && flightSpeed !== null) {
    state.flight = { seed: flightSeed, speed: flightSpeed };
  }

  return state;
}
