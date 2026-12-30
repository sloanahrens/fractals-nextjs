/**
 * `renderFrame` draws the picture `renderRgba` draws for the same view, with and
 * without an orbit trap, and refuses a request that is not a picture.
 */
import { describe, expect, it } from "vitest";

import type { TrapShape } from "../../types/fractal";
import { defaultVariant, resolveFractalKind } from "../fractalTypes";
import { type FrameRequest, renderFrame } from "../flightFrame";
import { autoIterations, calculateZoomBounds } from "../mandelbrot";
import { renderRgba } from "../renderRgba";

const base: FrameRequest = {
  id: 7,
  type: "mandelbrot",
  variant: "",
  view: { centerX: -0.75, centerY: 0.1, zoom: 2 },
  width: 24,
  height: 16,
  scheme: "fire",
  reverse: true,
  shift: 0.25,
};

describe("renderFrame", () => {
  it.each<[TrapShape | undefined, string, string]>([
    [undefined, "mandelbrot", ""],
    ["circle", "mandelbrot", ""],
    ["point", "julia", defaultVariant("julia")],
  ])(
    "answers the bytes renderRgba draws (trap %s, %s)",
    (trap, type, variant) => {
      const { centerX, centerY, zoom } = base.view;
      const expected = renderRgba(
        calculateZoomBounds(centerX, centerY, zoom),
        base.width,
        base.height,
        autoIterations(zoom),
        base.scheme,
        resolveFractalKind(type, variant),
        true,
        { reverse: true, shift: 0.25 },
        trap,
      );
      const frame = renderFrame({ ...base, type, variant, trap });

      expect(frame.pixels.length).toBe(24 * 16 * 4);
      expect(frame).toEqual({ id: 7, pixels: expected, width: 24, height: 16 });
    },
  );

  it.each<[string, Partial<FrameRequest>]>([
    ["an unknown fractal", { type: "no-such-fractal" }],
    ["a zero width", { width: 0 }],
    ["a fractional height", { height: 2.5 }],
    ["a NaN centre", { view: { centerX: NaN, centerY: 0, zoom: 1 } }],
    ["a zero zoom", { view: { centerX: 0, centerY: 0, zoom: 0 } }],
    ["an infinite zoom", { view: { centerX: 0, centerY: 0, zoom: Infinity } }],
    ["an infinite shift", { shift: Infinity }],
  ])("refuses %s rather than drawing it", (_label, over) => {
    expect(() => renderFrame({ ...base, ...over })).toThrow(RangeError);
  });
});
