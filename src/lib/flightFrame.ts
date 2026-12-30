/**
 * One key frame of a flight, as pure data: a view in, its pixels out. It draws
 * what the page draws for that view, so a worker can run it off the page's
 * thread. Nothing here touches a worker, the DOM or `window`.
 */
import type { ColorScheme, TrapShape } from "../types/fractal";
import { FRACTAL_TYPES, resolveFractalKind } from "./fractalTypes";
import { autoIterations, calculateZoomBounds } from "./mandelbrot";
import { renderRgba } from "./renderRgba";
import type { WanderView } from "./wander";

/** A key frame to compute: which picture, at what size, coloured how. */
export interface FrameRequest {
  id: number; // chosen by the caller; the frame carries it back
  type: string; // an id from FRACTAL_TYPES
  variant: string; // the fractal's setting, ignored where it has none
  view: WanderView;
  width: number;
  height: number;
  scheme: ColorScheme;
  reverse: boolean;
  shift: number;
  trap?: TrapShape; // absent is the count picture
}

/** `width * height * 4` bytes of RGBA, top row first. */
export interface Frame {
  id: number;
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Compute a key frame.
 * @throws RangeError for a request that is not a picture: an unknown fractal, a
 *   size that is not a positive whole number, a non-finite centre, a zoom that
 *   is not positive and finite, or a non-finite shift.
 */
export function renderFrame(request: FrameRequest): Frame {
  const { id, type, variant, view, width, height } = request;
  const { scheme, reverse, shift, trap } = request;

  if (!FRACTAL_TYPES.some((fractal) => fractal.id === type)) {
    throw new RangeError(`unknown fractal "${type}"`);
  }
  if (!isWhole(width) || !isWhole(height)) {
    throw new RangeError("size must be whole, positive pixels");
  }
  if (!Number.isFinite(view.centerX) || !Number.isFinite(view.centerY)) {
    throw new RangeError("centre must be finite");
  }
  if (!Number.isFinite(view.zoom) || view.zoom <= 0) {
    throw new RangeError("zoom must be positive and finite");
  }
  if (!Number.isFinite(shift)) throw new RangeError("shift must be finite");

  const bounds = calculateZoomBounds(view.centerX, view.centerY, view.zoom);
  const pixels = renderRgba(
    bounds,
    width,
    height,
    autoIterations(view.zoom),
    scheme,
    resolveFractalKind(type, variant),
    true,
    { reverse, shift },
    trap,
  );

  return { id, pixels, width, height };
}

const isWhole = (value: number): boolean =>
  Number.isInteger(value) && value > 0;
