import { describe, expect, it, vi } from "vitest";
import type { FractalKind } from "../../types/fractal";
import { cameraAt, viewAt } from "../flightCamera";
import { FLIGHT_SPEEDS, KEY_FRAMES, KEY_FRAME_SECONDS, type FlightPlayerOptions, type FlightSpeed, playFlight } from "../flightPlayer";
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
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function defaults(clock: ReturnType<typeof fakeClock>) {
  const draws: { from: string; to: string; camera: ReturnType<typeof cameraAt> }[] = [];
  const onDone = vi.fn();
  const onError = vi.fn();
  const render = vi.fn((view: WanderView) => Promise.resolve(PICTURES.get(view)!));
  const nextKeyView = vi.fn((current: WanderView) =>
    current === VIEWS[KEY_FRAMES] ? null : { view: VIEWS[VIEWS.indexOf(current) + 1], heading: HEADING },
  );
  const options: FlightPlayerOptions<string> = {
    start: { view: VIEWS[0], heading: HEADING, picture: picture(0) },
    kind: KIND, width: WIDTH, height: HEIGHT, nextKeyView, rng: () => 0, render,
    draw: (from, to, camera) => draws.push({ from, to, camera }),
    requestFrame: clock.requestFrame, cancelFrame: clock.cancelFrame, onDone, onError,
  };
  return { draws, onDone, onError, render, options };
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

  it("pause returns the view on screen and draws nothing until resume finishes the move", async () => {
    const clock = fakeClock();
    const { draws, onDone, options } = defaults(clock);
    const control = playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    await Promise.resolve();
    clock.frame(500);
    const paused = control.pause();
    expect(paused).toEqual(viewAt(VIEWS[0], CAMERA_AT(0, 1, 0.25), WIDTH, HEIGHT));
    expect(paused).not.toEqual(VIEWS[0]);
    expect(control.pause()).toBe(paused);
    expect(clock.pending()).toBe(0);
    const drawn = draws.length;
    clock.frame(5000);
    expect(draws.length).toBe(drawn);
    control.resume();
    clock.frame(10_000);
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 0.25));
    clock.frame(11_500);
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 1));
    expect(onDone).not.toHaveBeenCalled();
  });

  it("pause before the first frame or between moves returns the current key view", async () => {
    const first = playFlight(defaults(fakeClock()).options);
    expect(first.pause()).toEqual(VIEWS[0]);
    const clock = fakeClock();
    const { options } = defaults(clock);
    const late = deferred<string>();
    let calls = 0;
    options.render = (view) => (++calls === 2 ? late.promise : Promise.resolve(PICTURES.get(view)!));
    const control = playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    clock.frame(MOVE_MS);
    expect(control.pause()).toEqual(VIEWS[1]);
  });

  it("after stop, a late answer draws nothing and requests nothing", async () => {
    const clock = fakeClock();
    const { draws, onDone, options } = defaults(clock);
    const late = deferred<string>();
    let calls = 0;
    options.render = (view) => (++calls === 2 ? late.promise : Promise.resolve(PICTURES.get(view)!));
    options.cancelFrame = () => undefined;
    const control = playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    const drawn = draws.length;
    control.stop();
    late.resolve(picture(2));
    await Promise.resolve();
    clock.frame(MOVE_MS);
    clock.frame(2 * MOVE_MS);
    expect(draws.length).toBe(drawn);
    expect(calls).toBe(2);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("after stop, a late rejection calls nothing", async () => {
    const clock = fakeClock();
    const { draws, onDone, onError, options } = defaults(clock);
    const late = deferred<string>();
    let calls = 0;
    options.render = (view) => (++calls === 2 ? late.promise : Promise.resolve(PICTURES.get(view)!));
    const control = playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    const drawn = draws.length;
    control.stop();
    late.reject(new Error("no frame"));
    await Promise.resolve();
    expect(onError).not.toHaveBeenCalled();
    expect(draws.length).toBe(drawn);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a rejected render calls onError once and stops", async () => {
    const clock = fakeClock();
    const { draws, onDone, onError, options } = defaults(clock);
    const late = deferred<string>();
    let calls = 0;
    options.render = (view) => (++calls === 2 ? late.promise : Promise.resolve(PICTURES.get(view)!));
    playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    const drawn = draws.length;
    const failure = new Error("no frame");
    late.reject(failure);
    await Promise.resolve();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(clock.pending()).toBe(0);
    clock.frame(MOVE_MS);
    expect(draws.length).toBe(drawn);
    expect(calls).toBe(2);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a speed change applies from the next move", async () => {
    const clock = fakeClock();
    const { draws, options } = defaults(clock);
    const control = playFlight(options);
    await Promise.resolve();
    clock.frame(0);
    await Promise.resolve();
    control.setSpeed("fast");
    clock.frame(1000);
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(0, 1, 0.5));
    clock.frame(MOVE_MS);
    await Promise.resolve();
    clock.frame(MOVE_MS + 1000);
    expect(draws.at(-1)?.camera).toEqual(CAMERA_AT(1, 2, 1000 / 1500));
  });

  it("a flight started slow lasts round(45 / 3) key frames", async () => {
    const clock = fakeClock();
    const { onDone, options } = defaults(clock);
    const SLOW_MS = FLIGHT_SPEEDS.slow * 1000;
    playFlight({ ...options, speed: "slow" });
    await Promise.resolve();
    clock.frame(0);
    await Promise.resolve();
    for (let move = 1; move < 15; move++) { clock.frame(move * SLOW_MS); await Promise.resolve(); }
    expect(onDone).not.toHaveBeenCalled();
    clock.frame(15 * SLOW_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("setSpeed refuses a speed name it does not know", () => {
    const clock = fakeClock();
    const { options } = defaults(clock);
    const control = playFlight(options);
    expect(() => control.setSpeed("warp" as FlightSpeed)).toThrow(RangeError);
  });

  it.each<[string, Partial<FlightPlayerOptions<string>>]>([
    ["a zero width", { width: 0 }],
    ["a negative height", { height: -1 }],
    ["a NaN width", { width: NaN }],
    ["a zero start zoom", { start: { view: { centerX: 0, centerY: 0, zoom: 0 }, heading: HEADING, picture: "p" } }],
    ["a NaN start center", { start: { view: { centerX: NaN, centerY: 0, zoom: 1 }, heading: HEADING, picture: "p" } }],
    ["an unknown speed", { speed: "warp" as FlightSpeed }],
    ["a null speed", { speed: null as unknown as FlightSpeed }],
  ])("refuses %s", (_name, over) => {
    const clock = fakeClock();
    const { onDone, options } = defaults(clock);
    expect(() => playFlight({ ...options, ...over })).toThrow(RangeError);
    expect(clock.pending()).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });
});
