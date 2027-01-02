/** The camera move between two key frames of a flight: a pure function mapping
 * a time to the part of the last picture to show, where the next picture is
 * drawn on the canvas, and the weight of the next. It also places the next
 * picture over the same points of the last one, because a fade between
 * misaligned pictures shows as a blur. */
import { BASE_HEIGHT, BASE_WIDTH } from "./mandelbrot";
import type { WanderView } from "./wander";

/** The part of the source picture to show, in its pixels, where the next
 * picture is drawn on the canvas, in canvas pixels, and the blend weight. */
export interface FlightCamera {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  blend: number;
}

/** Fraction of the move at which the next key frame starts blending in. */
export const BLEND_START = 0.7;

// Slack allowed on the containment check for floating-point arithmetic.
const EPSILON = 1e-9;

/**
 * The camera at time `t` of the move from `from` to `to`, with `from` drawn at
 * `width` by `height` pixels. `to` must lie inside `from`; the zoom interpolates
 * on its logarithm about one fixed screen point, and `t` outside [0, 1] is
 * clamped. Throws RangeError when `t`, the size or a view is invalid, or `to`
 * lies outside `from`.
 */
export function cameraAt(
  from: WanderView,
  to: WanderView,
  t: number,
  width: number,
  height: number,
): FlightCamera {
  if (!Number.isFinite(t)) throw new RangeError("t must be finite");
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError("width and height must be positive finite numbers");
  }
  const valid = (v: WanderView) =>
    Number.isFinite(v.centerX) && Number.isFinite(v.centerY) && Number.isFinite(v.zoom) && v.zoom > 0;
  if (!valid(from) || !valid(to)) throw new RangeError("views must have finite centers and a positive finite zoom");

  const time = Math.min(1, Math.max(0, t));
  const w0 = BASE_WIDTH / from.zoom;
  const w1 = BASE_WIDTH / to.zoom;
  const h0 = BASE_HEIGHT / from.zoom;
  const h1 = BASE_HEIGHT / to.zoom;
  const inside =
    to.centerX - w1 / 2 >= from.centerX - w0 / 2 - EPSILON &&
    to.centerX + w1 / 2 <= from.centerX + w0 / 2 + EPSILON &&
    to.centerY - h1 / 2 >= from.centerY - h0 / 2 - EPSILON &&
    to.centerY + h1 / 2 <= from.centerY + h0 / 2 + EPSILON;
  if (!inside) throw new RangeError("the target view must lie inside the source view");

  const blend = Math.min(1, Math.max(0, (time - BLEND_START) / (1 - BLEND_START)));
  if (from.zoom === to.zoom) {
    return { sx: 0, sy: 0, sw: width, sh: height, dx: 0, dy: 0, dw: width, dh: height, blend };
  }

  const k = Math.exp(time * Math.log(from.zoom / to.zoom));
  const sw = width * k;
  const sh = height * k;
  const anchorX = (0.5 + (to.centerX - from.centerX) / (w0 - w1)) * width;
  const anchorY = (0.5 + (to.centerY - from.centerY) / (h0 - h1)) * height;
  const sx = Math.min(Math.max(anchorX * (1 - k), 0), width - sw);
  const sy = Math.min(Math.max(anchorY * (1 - k), 0), height - sh);
  // The rectangle of `to` in `from`'s pixels, then its place in the crop shown.
  const tx = ((to.centerX - w1 / 2 - (from.centerX - w0 / 2)) * width) / w0;
  const ty = ((to.centerY - h1 / 2 - (from.centerY - h0 / 2)) * height) / h0;
  const tw = (w1 * width) / w0;
  const th = (h1 * height) / h0;
  const dx = ((tx - sx) * width) / sw;
  const dy = ((ty - sy) * height) / sh;
  const dw = (tw * width) / sw;
  const dh = (th * height) / sh;

  return { sx, sy, sw, sh, dx, dy, dw, dh, blend };
}

/**
 * The view that `camera`'s source rectangle of `from`'s picture, drawn at
 * `width` by `height` pixels, shows; throws RangeError on invalid input.
 */
export function viewAt(from: WanderView, camera: FlightCamera, width: number, height: number): WanderView {
  const { sx, sy, sw, sh } = camera;
  const valid = Number.isFinite(from.centerX) && Number.isFinite(from.centerY) && Number.isFinite(sx) && Number.isFinite(sy)
    && [width, height, from.zoom, sw, sh].every((n) => Number.isFinite(n) && n > 0);
  if (!valid) throw new RangeError("viewAt needs a positive size, a valid view and a positive source rectangle");
  const w0 = BASE_WIDTH / from.zoom;
  const h0 = BASE_HEIGHT / from.zoom;
  return {
    centerX: from.centerX + ((sx + sw / 2) / width - 0.5) * w0,
    centerY: from.centerY + ((sy + sh / 2) / height - 0.5) * h0,
    zoom: from.zoom * (width / sw),
  };
}
