/**
 * The page's side of a view link: what a decoded link means as the values the
 * page holds, and when the address bar may be written.
 *
 * `viewLinkToUpdates` fills every field the link did not carry (including
 * refused fields): the centre and zoom from the frame of the fractal the link
 * names — so a link naming a picture and no place is about its whole view — and
 * every other field from the view the page opens on (`DEFAULT_VIEW_LINK_UPDATES`).
 * The filling lives here rather than in the page so the whole rule can be
 * driven in Node. `viewLinkUpdatesFrom` is that reading and filling in one
 * call, for the loaded fragment and every `hashchange` (a paste is a load).
 *
 * The rest is the throttle: a view moves many times a second, and a
 * `replaceState` per settled view is work for a string nobody reads.
 * `shouldWriteLink` allows a write at most once per `LINK_WRITE_INTERVAL_MS`
 * and never for a view the bar already describes.
 */

import type { ColorScheme, TrapShape } from "../types/fractal";
import {
  defaultVariant,
  defaultViewFor,
  isVariantValue,
  variantOn,
} from "./fractalTypes";
import { DEFAULT_REVERSE, DEFAULT_SHIFT } from "./paletteControls";
import { decodeView, type ViewLinkState } from "./viewLink";

/**
 * A view as the page holds it: one value per piece of state a link can move.
 * Every field is present, so applying a link is a plain assignment a field
 * rather than a set of questions about which fields arrived.
 */
export interface ViewLinkUpdates {
  /** Id of the fractal to draw, from {@link FRACTAL_TYPES} */
  fractalType: string;
  /**
   * The fractal's variant (see `fractalVariants`). One string for every
   * fractal, kept across a change to a fractal that takes none, so it opens on
   * Julia's default whatever fractal the page opens on.
   */
  variant: string;
  /** Real part of the centre of the view */
  centerX: number;
  /** Imaginary part of the centre of the view */
  centerY: number;
  /** Magnification, 1 for the whole base view */
  zoomLevel: number;
  /** Colour scheme to draw in */
  colorScheme: ColorScheme;
  /** Whether the colour scheme is walked backwards (`ColorOptions.reverse`) */
  reverse: boolean;
  /** How far round the palette the colours start (`ColorOptions.shift`) */
  shift: number;
  /** The orbit trap that colours the picture, or null for the iteration count */
  trap: TrapShape | null;
  /** Whether the zoom picks the iteration count */
  autoIterationsOn: boolean;
  /** The count the slider is on, in force when auto is off */
  maxIterations: number;
  /** Canvas width in pixels */
  canvasWidth: number;
  /** Canvas height in pixels */
  canvasHeight: number;
}

/** Where the Mandelbrot set is framed, which is where the page opens. */
const DEFAULT_VIEW = defaultViewFor("mandelbrot");

/**
 * The view the page opens on, and so the view a link's missing fields leave
 * alone. The page takes its initial state from this, so a fresh visit and a
 * link's defaults are the same view.
 */
export const DEFAULT_VIEW_LINK_UPDATES: ViewLinkUpdates = {
  fractalType: "mandelbrot",
  variant: defaultVariant("julia"),
  centerX: DEFAULT_VIEW.centerX,
  centerY: DEFAULT_VIEW.centerY,
  zoomLevel: DEFAULT_VIEW.zoom,
  colorScheme: "classic",
  reverse: DEFAULT_REVERSE,
  shift: DEFAULT_SHIFT,
  trap: null,
  autoIterationsOn: true,
  maxIterations: 100,
  canvasWidth: 800,
  canvasHeight: 600,
};

/** Height of the fixed top bar (`--top-bar-height` in `globals.css`). */
const TOP_BAR_HEIGHT = 48;

/** The larger default canvas, 4 x 3 as every size the app offers is. */
const WIDE_CANVAS_SIZE = { width: 1200, height: 900 };

/** The canvas size a window opens on when its link names none: 1200 x 900
 * where the window can show it under the top bar, else the standard size. */
export function defaultCanvasSize(
  windowWidth: number,
  windowHeight: number,
): { width: number; height: number } {
  const usableWidth = Math.min(
    windowWidth,
    ((windowHeight - TOP_BAR_HEIGHT) * 4) / 3,
  );

  if (usableWidth >= WIDE_CANVAS_SIZE.width) return { ...WIDE_CANVAS_SIZE };

  return {
    width: DEFAULT_VIEW_LINK_UPDATES.canvasWidth,
    height: DEFAULT_VIEW_LINK_UPDATES.canvasHeight,
  };
}

/**
 * What a decoded link means for the page.
 *
 * A field the link did not carry keeps the page's opening value — except the
 * centre and zoom, which keep the frame of the fractal the link names, since a
 * link may name a picture and no place in it (`#v=1&f=julia&k=Dendrite&z=400`)
 * and the page's own centre is the Mandelbrot set's (framing Julia there draws
 * empty plane). Filling from `defaultViewFor` matches the fractal switcher, so
 * a link with no centre asks for the whole view of its fractal; each of the
 * three is judged on its own, so a zoom without a centre keeps the zoom.
 *
 * The variant is applied only to a fractal that can draw it, the codec's own
 * rule seen from this side, and judged once more on the way in so this
 * function's answer depends only on its argument. A fractal that takes a
 * variant and is not given a usable one opens on its own default (the
 * Multibrot on power 3), not on Julia's constant.
 *
 * @param decoded - The fields a link carried, as `decodeView` read them
 * @returns The values to set, one a field, defaults included
 */
export function viewLinkToUpdates(
  decoded: Partial<ViewLinkState>,
): ViewLinkUpdates {
  const defaults = DEFAULT_VIEW_LINK_UPDATES;
  const fractalType = decoded.fractalType ?? defaults.fractalType;
  // The named fractal's frame, or the Mandelbrot set's when none is named: the
  // fractal the link falls back to, so the opening view is left as it was.
  const frame = defaultViewFor(fractalType);

  return {
    fractalType,
    variant: isVariantValue(fractalType, decoded.variant)
      ? decoded.variant
      : variantOn(fractalType, defaults.variant),
    centerX: decoded.centerX ?? frame.centerX,
    centerY: decoded.centerY ?? frame.centerY,
    zoomLevel: decoded.zoomLevel ?? frame.zoom,
    colorScheme: decoded.colorScheme ?? defaults.colorScheme,
    reverse: decoded.reverse ?? defaults.reverse,
    shift: decoded.shift ?? defaults.shift,
    trap: decoded.trap ?? defaults.trap,
    autoIterationsOn: decoded.autoIterationsOn ?? defaults.autoIterationsOn,
    maxIterations: decoded.maxIterations ?? defaults.maxIterations,
    canvasWidth: decoded.canvasWidth ?? defaults.canvasWidth,
    canvasHeight: decoded.canvasHeight ?? defaults.canvasHeight,
  };
}

/**
 * The view a fragment means, read and filled in one call: the loaded fragment
 * and every later `hashchange` (an address-bar edit, never a reload) want the
 * same answer, and a paste is a load.
 *
 * A fragment this build cannot read in full — another version, a typo, not a
 * link at all — is not refused and not half-applied: what it carries is
 * applied and the opening view stands for the rest (see
 * {@link viewLinkToUpdates}). Ignoring it would leave the bar contradicting
 * the canvas, since the address-bar follower only writes settled renders; read
 * and written back, bar and canvas agree.
 *
 * @param fragment - The fragment, as `window.location.hash` gives it: with its
 *   leading `#` when the address bar has one
 * @returns The values to set, the page's opening view for anything the
 *   fragment did not say
 */
export function viewLinkUpdatesFrom(fragment: string): ViewLinkUpdates {
  return viewLinkToUpdates(decodeView(fragment));
}

/**
 * How long the address bar is left alone after a write, in milliseconds. Half a
 * second keeps it behind a drag instead of rewriting it a dozen times, while
 * still describing what is on screen by the time anyone could copy it.
 */
export const LINK_WRITE_INTERVAL_MS = 500;

/**
 * Whether the address bar may be written now: not for a fragment it already
 * carries, and not within {@link LINK_WRITE_INTERVAL_MS} of the last write.
 * Being held back is not dropped — the caller returns with
 * {@link linkWriteDelayMs} — so a view is only written late.
 *
 * @param previous - What the address bar says now
 * @param next - The fragment the view on screen produces
 * @param nowMs - The current time
 * @param lastWriteMs - When this page last wrote the address bar, or any time
 *   far enough in the past that a first write is not held back
 * @returns True when the write may happen now
 */
export function shouldWriteLink(
  previous: string,
  next: string,
  nowMs: number,
  lastWriteMs: number,
): boolean {
  if (previous === next) return false;

  return nowMs - lastWriteMs >= LINK_WRITE_INTERVAL_MS;
}

/**
 * How long the address bar must be left alone yet, in milliseconds; zero once
 * the interval is out, so a caller can always schedule with it.
 *
 * @param nowMs - The current time
 * @param lastWriteMs - When this page last wrote the address bar
 * @returns Milliseconds to wait, never negative
 */
export function linkWriteDelayMs(nowMs: number, lastWriteMs: number): number {
  return Math.max(0, LINK_WRITE_INTERVAL_MS - (nowMs - lastWriteMs));
}
