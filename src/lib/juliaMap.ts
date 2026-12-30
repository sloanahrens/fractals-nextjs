import type { ComplexNumber, FractalBounds } from "../types/fractal";
import { calculateZoomBounds } from "./mandelbrot";

/**
 * The Julia map: the Mandelbrot set drawn small, as the chart of Julia
 * constants.
 *
 * A custom constant may name any point with each part within 2 (see
 * `./julia`), and the frame is that box — the app's base 4 by 3 view, x -2 to
 * 2 by y -1.5 to 1.5 — not centred on the set, so every point of the inset is
 * a constant the app accepts. The far left edge names -2, where the set's
 * left tip sits. This module is the inset-to-plane mapping and its inverse,
 * plus the constants the component draws and steps by; nothing touches the DOM.
 */

/** Width of the inset in pixels. */
export const JULIA_MAP_WIDTH = 160;

/** Height of the inset in pixels. */
export const JULIA_MAP_HEIGHT = 120;

/**
 * The iteration cap the map is drawn at: low on purpose, since it is a chart
 * of where the set is, not a picture to walk into. A boundary point is a pixel
 * wide at this size, and 60 keeps the draw to a couple of milliseconds.
 */
export const JULIA_MAP_ITERATIONS = 60;

/**
 * How far one arrow-key press moves the constant, as a share of the inset's
 * width. The inset and the plane it shows are both 4:3, so a pixel is the same
 * step in both axes: 1/50 of the width is 0.08 of the plane either way.
 */
export const JULIA_MAP_ARROW_STEP = 1 / 50;

/**
 * The control's accessible name: it says what pointing does as well as what
 * the picture is, because the map is a control, not an illustration.
 */
export const JULIA_MAP_LABEL = "Pick the Julia constant on the Mandelbrot map";

/**
 * The region of the plane the inset draws: the app's base view at zoom 1,
 * centred on the origin (see the module comment).
 */
export function juliaMapBounds(): FractalBounds {
  return calculateZoomBounds(0, 0, 1);
}

/**
 * How far along one axis a pixel sits, as 0..1 of that axis. A pixel outside
 * the inset is held to the nearer edge, not dropped, so a drag that runs off
 * the inset keeps picking the edge's point; a ring for a constant the map
 * cannot show sits there too. A non-positive extent or non-finite value
 * reads as the start, so no NaN reaches a constant's name.
 */
function axisFraction(value: number, extent: number): number {
  if (!(extent > 0) || !Number.isFinite(value)) return 0;

  return Math.min(Math.max(value, 0), extent) / extent;
}

/**
 * The point of the plane an inset pixel stands for; (x, y) from the inset's
 * top-left corner, held inside its region.
 */
export function insetPointToComplex(
  x: number,
  y: number,
  width: number,
  height: number,
  bounds: FractalBounds,
): ComplexNumber {
  const column = axisFraction(x, width);
  const row = axisFraction(y, height);

  return {
    real: bounds.minReal + column * (bounds.maxReal - bounds.minReal),
    imaginary:
      bounds.minImaginary + row * (bounds.maxImaginary - bounds.minImaginary),
  };
}

/**
 * Where a point of the plane sits in the inset — the inverse of
 * {@link insetPointToComplex}, clamped the same way, so a constant from a link
 * outside the frame puts its ring on the edge.
 */
export function complexToInsetPoint(
  point: ComplexNumber,
  width: number,
  height: number,
  bounds: FractalBounds,
): { x: number; y: number } {
  const realSpan = bounds.maxReal - bounds.minReal;
  const imaginarySpan = bounds.maxImaginary - bounds.minImaginary;

  return {
    x:
      axisFraction(point.real - bounds.minReal, realSpan) *
      Math.max(width, 0),
    y:
      axisFraction(point.imaginary - bounds.minImaginary, imaginarySpan) *
      Math.max(height, 0),
  };
}

/**
 * The point one arrow-key press moves to: {@link JULIA_MAP_ARROW_STEP} of the
 * inset's width in both axes, through the clamped mapping so a press at an
 * edge holds the constant there. Vertical is -1 up the picture, 1 down.
 */
export function stepJuliaMapPoint(
  point: ComplexNumber,
  horizontal: -1 | 0 | 1,
  vertical: -1 | 0 | 1,
  width: number,
  height: number,
  bounds: FractalBounds,
): ComplexNumber {
  const here = complexToInsetPoint(point, width, height, bounds);
  const step = width * JULIA_MAP_ARROW_STEP;

  return insetPointToComplex(
    here.x + horizontal * step,
    here.y + vertical * step,
    width,
    height,
    bounds,
  );
}
