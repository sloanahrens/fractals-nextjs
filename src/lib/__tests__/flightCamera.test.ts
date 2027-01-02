import { describe, expect, it } from "vitest";

import { cameraAt, viewAt } from "../flightCamera";
import { BASE_HEIGHT, BASE_WIDTH } from "../mandelbrot";
import type { WanderView } from "../wander";

const WIDTH = 800;
const HEIGHT = 600;
const FROM: WanderView = { centerX: -0.75, centerY: 0, zoom: 2 };
const TO: WanderView = { centerX: -0.5, centerY: 0.25, zoom: 8 };
const W0 = BASE_WIDTH / FROM.zoom;
const W1 = BASE_WIDTH / TO.zoom;
const H0 = BASE_HEIGHT / FROM.zoom;
const H1 = BASE_HEIGHT / TO.zoom;
const E = 1e-9;

describe("cameraAt", () => {
  it("is the whole picture at 0 and the target's place at 1, inside throughout", () => {
    expect(cameraAt(FROM, TO, 0, WIDTH, HEIGHT)).toMatchObject({ sx: 0, sy: 0, sw: WIDTH, sh: HEIGHT });
    const end = cameraAt(FROM, TO, 1, WIDTH, HEIGHT);
    expect(end.sx).toBeCloseTo(((TO.centerX - W1 / 2 - (FROM.centerX - W0 / 2)) * WIDTH) / W0, 9);
    expect(end.sy).toBeCloseTo(((TO.centerY - H1 / 2 - (FROM.centerY - H0 / 2)) * HEIGHT) / H0, 9);
    expect(end.sw).toBeCloseTo((W1 / W0) * WIDTH, 9);
    expect(end.sh).toBeCloseTo((H1 / H0) * HEIGHT, 9);
    for (let i = 0; i <= 100; i++) {
      const { sx, sy, sw, sh } = cameraAt(FROM, TO, i / 100, WIDTH, HEIGHT);
      expect(sx).toBeGreaterThanOrEqual(-E);
      expect(sy).toBeGreaterThanOrEqual(-E);
      expect(sx + sw).toBeLessThanOrEqual(WIDTH + E);
      expect(sy + sh).toBeLessThanOrEqual(HEIGHT + E);
    }
  });

  it("shrinks by equal ratios and keeps one screen point still", () => {
    const ratio = Math.pow(FROM.zoom / TO.zoom, 0.1);
    const u = 0.5 + (TO.centerX - FROM.centerX) / (W0 - W1);
    const v = 0.5 + (TO.centerY - FROM.centerY) / (H0 - H1);
    let previous = WIDTH;
    for (let i = 1; i <= 10; i++) {
      const { sx, sy, sw, sh } = cameraAt(FROM, TO, i / 10, WIDTH, HEIGHT);
      expect(sw / previous).toBeCloseTo(ratio, 9);
      previous = sw;
      expect((u * WIDTH - sx) / sw).toBeCloseTo(u, 9);
      expect((v * HEIGHT - sy) / sh).toBeCloseTo(v, 9);
    }
  });

  it.each([0.7, 0.85])("places the next picture on the same canvas points at t=%s", (t) => {
    const camera = cameraAt(FROM, TO, t, WIDTH, HEIGHT);
    const tx = ((TO.centerX - W1 / 2 - (FROM.centerX - W0 / 2)) * WIDTH) / W0;
    const ty = ((TO.centerY - H1 / 2 - (FROM.centerY - H0 / 2)) * HEIGHT) / H0;
    const tw = (W1 * WIDTH) / W0;
    const th = (H1 * HEIGHT) / H0;
    for (const u of [0, 1]) {
      for (const v of [0, 1]) {
        const x = ((tx + u * tw - camera.sx) * WIDTH) / camera.sw;
        const y = ((ty + v * th - camera.sy) * HEIGHT) / camera.sh;
        expect(camera.dx + u * camera.dw).toBeCloseTo(x, 6);
        expect(camera.dy + v * camera.dh).toBeCloseTo(y, 6);
      }
    }
  });

  it("draws the next picture over the whole canvas at t=1 and without zoom", () => {
    for (const camera of [cameraAt(FROM, TO, 1, WIDTH, HEIGHT), cameraAt(FROM, FROM, 0.5, WIDTH, HEIGHT)]) {
      expect(camera.dx).toBeCloseTo(0, 6);
      expect(camera.dy).toBeCloseTo(0, 6);
      expect(camera.dw).toBeCloseTo(WIDTH, 6);
      expect(camera.dh).toBeCloseTo(HEIGHT, 6);
    }
  });

  it("blends in from 0.7 to 1 and clamps t", () => {
    expect(cameraAt(FROM, TO, -0.5, WIDTH, HEIGHT)).toEqual(cameraAt(FROM, TO, 0, WIDTH, HEIGHT));
    expect(cameraAt(FROM, TO, 1.5, WIDTH, HEIGHT)).toEqual(cameraAt(FROM, TO, 1, WIDTH, HEIGHT));
    expect(cameraAt(FROM, TO, 0.5, WIDTH, HEIGHT).blend).toBe(0);
    expect(cameraAt(FROM, TO, 0.7, WIDTH, HEIGHT).blend).toBe(0);
    expect(cameraAt(FROM, TO, 0.85, WIDTH, HEIGHT).blend).toBeCloseTo(0.5, 12);
    expect(cameraAt(FROM, TO, 1, WIDTH, HEIGHT).blend).toBe(1);
  });

  it("stays still when the move does not zoom", () => {
    expect(cameraAt(FROM, FROM, 1, WIDTH, HEIGHT)).toMatchObject({ sx: 0, sy: 0, sw: WIDTH, sh: HEIGHT, blend: 1 });
  });

  it.each<[string, () => unknown]>([
    ["NaN t", () => cameraAt(FROM, TO, NaN, WIDTH, HEIGHT)],
    ["zero width", () => cameraAt(FROM, TO, 0.5, 0, HEIGHT)],
    ["negative height", () => cameraAt(FROM, TO, 0.5, WIDTH, -1)],
    ["zero zoom", () => cameraAt({ ...FROM, zoom: 0 }, TO, 0.5, WIDTH, HEIGHT)],
    ["NaN centre", () => cameraAt(FROM, { ...TO, centerY: NaN }, 0.5, WIDTH, HEIGHT)],
    ["outside target", () => cameraAt(FROM, { ...TO, centerX: 1, zoom: FROM.zoom }, 0.5, WIDTH, HEIGHT)],
  ])("refuses %s", (_name, call) => {
    expect(call).toThrow(RangeError);
  });
});

describe("viewAt", () => {
  it.each([0, 0.5, 1])("matches the camera's source rectangle at t=%s", (t) => {
    const camera = cameraAt(FROM, TO, t, WIDTH, HEIGHT);
    const view = viewAt(FROM, camera, WIDTH, HEIGHT);
    expect(view).toEqual({
      centerX: expect.closeTo(FROM.centerX + ((camera.sx + camera.sw / 2) / WIDTH - 0.5) * W0, 9),
      centerY: expect.closeTo(FROM.centerY + ((camera.sy + camera.sh / 2) / HEIGHT - 0.5) * H0, 9),
      zoom: expect.closeTo(FROM.zoom * (WIDTH / camera.sw), 9),
    });
  });

  it("refuses an invalid size, view or rectangle", () => {
    const camera = cameraAt(FROM, TO, 0.5, WIDTH, HEIGHT);
    expect(() => viewAt(FROM, camera, 0, HEIGHT)).toThrow(RangeError);
    expect(() => viewAt({ ...FROM, zoom: 0 }, camera, WIDTH, HEIGHT)).toThrow(RangeError);
    expect(() => viewAt(FROM, { ...camera, sw: 0 }, WIDTH, HEIGHT)).toThrow(RangeError);
    expect(() => viewAt(FROM, { ...camera, sx: NaN }, WIDTH, HEIGHT)).toThrow(RangeError);
  });
});
