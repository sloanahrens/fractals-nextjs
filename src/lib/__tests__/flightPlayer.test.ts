import { describe, expect, it, vi } from "vitest";
import type { FractalKind } from "../../types/fractal";
import { cameraAt } from "../flightCamera";
import { KEY_FRAMES, KEY_FRAME_SECONDS, type FlightPlayerOptions, playFlight } from "../flightPlayer";
import { ZOOM_PER_KEY, type Heading } from "../flightPath";
import type { WanderView } from "../wander";

const WIDTH = 80;
const HEIGHT = 60;
const MOVE_MS = KEY_FRAME_SECONDS * 1000;
const HEADING: Heading = { x: 1, y: 0 };
const KIND: FractalKind = { id: "any", iterations: () => 1 };
const VIEWS: WanderView[] = Array.from({ length: KEY_FRAMES + 1 }, (_, i) => ({ centerX: 0, centerY: 0, zoom: ZOOM_PER_KEY ** i }));
const picture = (i: number) => `picture-${i}`;
const PICTURES = new Map(VIEWS.map((view, i) => [view, picture(i)]));
const CAMERA_AT = (a: number, b: number, t: number) => cameraAt(VIEWS[a], VIEWS[b], t, WIDTH, HEIGHT);

function fakeClock() {
  let next = 1;
  const queued = new Map<number, (time: number) => void>();
  return {
    requestFrame: (callback: (time: number) => void) => { const handle = next++; queued.set(handle, callback); return handle; },
    cancelFrame: (handle: number) => void queued.delete(handle),
    pending: () => queued.size,
    frame: (time: number) => { const callbacks = [...queued.values()]; queued.clear(); callbacks.forEach((callback) => callback(time)); },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function defaults(clock: ReturnType<typeof fakeClock>) {
  const draws: { from: string; to: string; camera: ReturnType<typeof cameraAt> }[] = [];
  const onDone = vi.fn();
  const render = vi.fn((view: WanderView) => Promise.resolve(PICTURES.get(view)!));
  const nextKeyView = vi.fn((current: WanderView) =>
    current === VIEWS[KEY_FRAMES] ? null : { view: VIEWS[VIEWS.indexOf(current) + 1], heading: HEADING },
  );
  const options: FlightPlayerOptions<string> = {
    start: { view: VIEWS[0], heading: HEADING, picture: picture(0) },
    kind: KIND, width: WIDTH, height: HEIGHT, nextKeyView, rng: () => 0, render,
    draw: (from, to, camera) => draws.push({ from, to, camera }),
    requestFrame: clock.requestFrame, cancelFrame: clock.cancelFrame, onDone,
  };
  return { draws, onDone, render, options };
}

describe("playFlight", () => {
  it("takes 2 s a move and ends after the 23rd key frame", async () => {
    const clock = fakeClock();
    const { draws, onDone, render, options } = defaults(clock);
    playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    await Promise.resolve();
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 0));
    clock.frame(1000);
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 0.5));
    clock.frame(1999);
    expect(onDone).not.toHaveBeenCalled();
    clock.frame(MOVE_MS);
    await Promise.resolve();
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 1));
    expect(onDone).not.toHaveBeenCalled();
    for (let move = 2; move <= KEY_FRAMES; move++) { clock.frame(move * MOVE_MS); await Promise.resolve(); }
    expect(render).toHaveBeenCalledTimes(KEY_FRAMES);
    expect(draws.at(-1)?.to).toBe(picture(KEY_FRAMES));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(VIEWS[KEY_FRAMES]);
  });

  it("holds at t = 1 while a key frame is late and flies on when it arrives", async () => {
    const clock = fakeClock();
    const { draws, onDone, options } = defaults(clock);
    const late = deferred<string>();
    let calls = 0;
    options.render = (view) => (++calls === 2 ? late.promise : Promise.resolve(PICTURES.get(view)!));
    playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    clock.frame(MOVE_MS);
    clock.frame(2 * MOVE_MS);
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 1));
    expect(draws.at(-2)?.camera).toEqual(CAMERA_AT(0, 1, 1));
    expect(onDone).not.toHaveBeenCalled();
    late.resolve(picture(2));
    await Promise.resolve();
    clock.frame(2 * MOVE_MS + 500);
    expect(draws.at(-1)).toEqual({ from: picture(1), to: picture(2), camera: CAMERA_AT(1, 2, 0) });
    clock.frame(2 * MOVE_MS + 1500);
    expect(draws.at(-1)).toEqual({ from: picture(1), to: picture(2), camera: CAMERA_AT(1, 2, 0.5) });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("calls onDone with the last view when nextKeyView returns null", async () => {
    const immediate = fakeClock();
    const none = defaults(immediate);
    none.options.nextKeyView = () => null;
    playFlight(none.options);
    expect(none.onDone).toHaveBeenCalledWith(VIEWS[0]);
    expect(none.render).not.toHaveBeenCalled();
    expect(immediate.pending()).toBe(0);
    const clock = fakeClock();
    const mid = defaults(clock);
    let calls = 0;
    mid.options.nextKeyView = () => (++calls === 1 ? { view: VIEWS[1], heading: HEADING } : null);
    playFlight(mid.options);
    await Promise.resolve();
    clock.frame(0);
    clock.frame(MOVE_MS);
    expect(mid.render).toHaveBeenCalledTimes(1);
    expect(mid.onDone).toHaveBeenCalledWith(VIEWS[1]);
  });

  it.each<[string, Partial<FlightPlayerOptions<string>>]>([
    ["a zero width", { width: 0 }],
    ["a negative height", { height: -1 }],
    ["a NaN width", { width: NaN }],
    ["a zero start zoom", { start: { view: { centerX: 0, centerY: 0, zoom: 0 }, heading: HEADING, picture: "p" } }],
    ["a NaN start centre", { start: { view: { centerX: NaN, centerY: 0, zoom: 1 }, heading: HEADING, picture: "p" } }],
  ])("refuses %s", (_name, over) => {
    const clock = fakeClock();
    const { onDone, options } = defaults(clock);
    expect(() => playFlight({ ...options, ...over })).toThrow(RangeError);
    expect(clock.pending()).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });
});
