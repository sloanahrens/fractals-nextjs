/**
 * The wallpaper shapes Download PNG can save the view in, and the frame each
 * draws.
 *
 * The screen is 4:3 with sizes that are whole multiples of the canvas
 * (`exportSize.ts`); wallpapers are a real screen's shape and pixels.
 *
 * A shape's frame is the screen view at the shape's aspect with the whole view
 * inside it, the extra plane going to the sides (wider than 4:3) or above and
 * below (taller), never cropped so nothing the visitor was looking at is cut
 * off. Pixels are square: the published size's own pixels decide the frame,
 * since shapes are rounded (1170 x 2532 is 9:19.48, not 9:19.5).
 */

import type { FractalBounds } from "../types/fractal";
import { appendToFileName } from "./exportSize";
import {
  BASE_HEIGHT,
  BASE_WIDTH,
  MIN_ZOOM,
  calculateZoomBounds,
} from "./mandelbrot";

/** The shape Download PNG opens on: the canvas's own 4:3 view. */
export const SCREEN_SHAPE_ID = "screen";

/** The screen view's aspect, 4:3, the shape `calculateZoomBounds` draws. */
export const SCREEN_ASPECT = BASE_WIDTH / BASE_HEIGHT;

/** One pixel size a wallpaper shape can be saved at. */
export interface WallpaperSize {
  width: number;
  height: number;
}

/** One shape the Shape select offers. */
export interface ExportShape {
  /** The select's value, and the id the page holds. */
  id: string;
  /** The select's text, naming the shape. */
  label: string;
  /**
   * The shape's part of a wallpaper's file name. The screen has one for
   * completeness but its saves keep their old names (`exportFileName`).
   */
  slug: string;
  /** The shape's nominal aspect, e.g. 16/9; published sizes round it. */
  aspect: number;
  /**
   * The sizes offered, smallest first; the screen's come from `exportSize.ts`.
   */
  sizes: WallpaperSize[];
}

/**
 * The shapes in Shape select order: the screen first, which the control opens
 * on.
 */
export const EXPORT_SHAPES: readonly ExportShape[] = [
  {
    id: SCREEN_SHAPE_ID,
    label: "Screen (4:3)",
    slug: "4x3",
    aspect: SCREEN_ASPECT,
    sizes: [],
  },
  {
    id: "desktop",
    label: "Desktop 16:9",
    slug: "16x9",
    aspect: 16 / 9,
    sizes: [
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
      { width: 3840, height: 2160 },
    ],
  },
  {
    id: "phone",
    label: "Phone 9:19.5",
    slug: "9x19.5",
    aspect: 9 / 19.5,
    sizes: [
      { width: 1170, height: 2532 },
      { width: 1290, height: 2796 },
    ],
  },
  {
    id: "square",
    label: "Square 1:1",
    slug: "1x1",
    aspect: 1,
    sizes: [
      { width: 1080, height: 1080 },
      { width: 2160, height: 2160 },
    ],
  },
];

/**
 * The shape an id names, or the screen for an unknown id — the same fallback
 * `resolveFractalKind` gives a fractal.
 */
export function exportShapeFor(id: string): ExportShape {
  return EXPORT_SHAPES.find((shape) => shape.id === id) ?? EXPORT_SHAPES[0];
}

/**
 * The region of the plane a picture at `aspect` draws: the view's centre,
 * always containing the screen's 4:3 view (wider keeps the height and widens,
 * taller keeps the width and heightens). A non-finite or non-positive zoom
 * falls back to 1 (`MIN_ZOOM`) and a bad aspect to the screen's, so no NaN or
 * infinity reaches the renderer.
 */
export function exportFrame(
  centerX: number,
  centerY: number,
  zoom: number,
  aspect: number,
): FractalBounds {
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : MIN_ZOOM;
  const view = calculateZoomBounds(centerX, centerY, scale);
  const shape = Number.isFinite(aspect) && aspect > 0 ? aspect : SCREEN_ASPECT;

  // The screen's shape: the bounds the page draws already, byte for byte.
  if (shape === SCREEN_ASPECT) return view;

  if (shape > SCREEN_ASPECT) {
    // Wider than the screen: keep the view's full height and fill the sides.
    // The social card's `cardBounds` (`ogView.ts`) applies the same rule for
    // its 1.91:1 shape; it is not shared because that module serves the
    // preview generator (`scripts/make-og-previews.mjs`) and this runs in the
    // browser.
    const halfWidth = ((BASE_HEIGHT / scale) * shape) / 2;

    return {
      minReal: centerX - halfWidth,
      maxReal: centerX + halfWidth,
      minImaginary: view.minImaginary,
      maxImaginary: view.maxImaginary,
    };
  }

  // Taller than the screen: keep the full width and add plane above and below.
  const halfHeight = BASE_WIDTH / scale / 2 / shape;

  return {
    minReal: view.minReal,
    maxReal: view.maxReal,
    minImaginary: centerY - halfHeight,
    maxImaginary: centerY + halfHeight,
  };
}

/**
 * The name a wallpaper saves under: the view's name with the shape and size
 * marked before the extension, e.g. `_16x9_3840x2160`, so sizes of one view
 * are told apart. The screen keeps its old names (`exportFileName`).
 */
export function wallpaperFileName(
  name: string,
  shape: ExportShape,
  width: number,
  height: number,
): string {
  return appendToFileName(name, `${shape.slug}_${width}x${height}`);
}
