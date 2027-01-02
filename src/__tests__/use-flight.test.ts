// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type FlightHandle, type FlightSettings, type UseFlightOptions, useFlight } from "../components/ui/useFlight";
import { cameraAt } from "../lib/flightCamera";
import { createFlightClient } from "../lib/flightClient";
import type { Frame, FrameRequest } from "../lib/flightFrame";
import { createRng, type WanderView } from "../lib/wander";

const WIDTH = 80;
const HEIGHT = 60;
const VIEW: WanderView = { centerX: -0.5, centerY: 0, zoom: 1 };
const SETTINGS: FlightSettings = { view: VIEW, type: "mandelbrot", variant: "", scheme: "classic", reverse: false, shift: 0 };

// The worker's stand-in: it records each request and rejects the ones `refuse` names.
function fakeClient(refuse: (request: FrameRequest) => boolean = () => false) {
  const client = {
    requests: [] as FrameRequest[],
    stopped: false,
    render(request: FrameRequest): Promise<Frame> {
      client.requests.push(request);
      const { id, width, height } = request;
      if (refuse(request)) return Promise.reject(new Error("render refused"));
      return Promise.resolve({ id, width, height, pixels: new Uint8ClampedArray(0) });
    },
    stop: () => void (client.stopped = true),
  };
  return client;
}

// A callback queued by requestFrame runs on the next frame(time).
function fakeClock() {
  let next = 1;
  const queued = new Map<number, (time: number) => void>();
  return {
    requestFrame: (callback: (time: number) => void) => (queued.set(next, callback), next++),
    cancelFrame: (handle: number) => void queued.delete(handle),
    pending: () => queued.size,
    frame: (time: number) => {
      const callbacks = [...queued.values()];
      queued.clear();
      callbacks.forEach((callback) => callback(time));
    },
  };
}

// Records each drawImage with the globalAlpha it was drawn at.
function fakeCanvas() {
  const draws: { source: unknown; args: number[]; alpha: number }[] = [];
  const context = {
    globalAlpha: 1,
    drawImage: (source: unknown, ...args: number[]) => void draws.push({ source, args, alpha: context.globalAlpha }),
  };
  return { ref: canvasRef(context), draws };
}

// A canvas ref whose 2d context is `context` (null for none), and whose width is `width`.
function canvasRef(context: unknown, width = WIDTH) {
  return { current: { width, height: HEIGHT, getContext: () => context } as unknown as HTMLCanvasElement };
}

// One macrotask turn: the flight chains only promises, so every queued callback runs before it returns.
const settle = () => new Promise<void>((done) => setTimeout(done, 0));

function mount(overrides: Partial<UseFlightOptions> = {}, refuse?: (request: FrameRequest) => boolean) {
  const clock = fakeClock();
  const client = fakeClient(refuse);
  const { ref, draws } = fakeCanvas();
  const onDone = vi.fn();
  const onError = vi.fn();
  const hook = renderHook(() =>
    useFlight({
      canvas: ref,
      onDone,
      onError,
      rng: createRng(7),
      createClient: () => client,
      requestFrame: clock.requestFrame,
      cancelFrame: clock.cancelFrame,
      frameSource: (frame) => ({ frame: frame.id }) as unknown as CanvasImageSource,
      ...overrides,
    }),
  );
  return { ...hook, clock, client, draws, onDone, onError };
}

// Starts a flight and plays its first move to the end.
async function flyOneMove(mounted: ReturnType<typeof mount>) {
  await mounted.result.current.start(SETTINGS);
  await settle();
  mounted.clock.frame(0);
  await settle();
  mounted.clock.frame(2000);
  await settle();
}

// Starts a flight and draws its first frame: where a frame that cannot be drawn fails.
async function startAndDrawFirstFrame(mounted: { result: { current: FlightHandle }; clock: ReturnType<typeof fakeClock> }) {
  await mounted.result.current.start(SETTINGS);
  await settle();
  mounted.clock.frame(0);
  await settle();
}

describe("useFlight", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("start renders the start view, then draws each move as the clock advances", async () => {
    const { result, clock, client, draws } = mount();
    await result.current.start(SETTINGS);
    await settle();
    expect(client.requests).toHaveLength(2);
    expect(client.requests[0].view).toEqual(VIEW);
    expect(client.requests[1].view).not.toEqual(VIEW);
    expect(draws).toEqual([]);

    clock.frame(0);
    expect(draws[0]).toEqual({ source: { frame: 1 }, args: [0, 0, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT], alpha: 1 });
    clock.frame(1000);
    const camera = cameraAt(VIEW, client.requests[1].view, 0.5, WIDTH, HEIGHT);
    expect(draws.at(-1)?.args.slice(0, 4)).toEqual([camera.sx, camera.sy, camera.sw, camera.sh]);
  });

  it("draws the next picture at the camera's place during the fade", async () => {
    const mounted = mount();
    await mounted.result.current.start(SETTINGS);
    await settle();
    mounted.clock.frame(0);
    mounted.clock.frame(1700);
    await settle();

    const camera = cameraAt(VIEW, mounted.client.requests[1].view, 0.85, WIDTH, HEIGHT);
    expect(mounted.draws.at(-2)?.args).toEqual([camera.sx, camera.sy, camera.sw, camera.sh, 0, 0, WIDTH, HEIGHT]);
    expect(mounted.draws.at(-1)?.args).toEqual([camera.dx, camera.dy, camera.dw, camera.dh]);
    expect(mounted.draws.at(-1)?.alpha).toBeCloseTo(camera.blend, 12);
  });

  it("pause returns the last key view shown, and resume flies on", async () => {
    const mounted = mount();
    await flyOneMove(mounted);
    const drawn = mounted.draws.length;

    const shown = mounted.result.current.pause();
    expect(shown?.zoom).toBeCloseTo(mounted.client.requests[1].view.zoom, 12);
    expect(shown?.centerX).toBeCloseTo(mounted.client.requests[1].view.centerX, 12);
    expect(shown?.centerY).toBeCloseTo(mounted.client.requests[1].view.centerY, 12);
    expect(mounted.clock.pending()).toBe(0);
    mounted.clock.frame(2500);
    expect(mounted.draws).toHaveLength(drawn);

    mounted.result.current.resume();
    mounted.clock.frame(2500);
    expect(mounted.draws.length).toBeGreaterThan(drawn);
  });

  it("stop returns the last key view, ends the client and reports nothing", async () => {
    const mounted = mount();
    await flyOneMove(mounted);
    const drawn = mounted.draws.length;

    const last = mounted.result.current.stop();
    expect(last?.zoom).toBeCloseTo(mounted.client.requests[1].view.zoom, 12);
    expect(last?.centerX).toBeCloseTo(mounted.client.requests[1].view.centerX, 12);
    expect(last?.centerY).toBeCloseTo(mounted.client.requests[1].view.centerY, 12);
    expect(mounted.client.stopped).toBe(true);
    mounted.clock.frame(3000);
    expect(mounted.draws).toHaveLength(drawn);
    expect(mounted.onDone).not.toHaveBeenCalled();
    expect(mounted.onError).not.toHaveBeenCalled();
  });

  it("unmounting stops the flight and terminates the client", async () => {
    const mounted = mount();
    await flyOneMove(mounted);

    mounted.unmount();

    expect(mounted.client.stopped).toBe(true);
    expect(mounted.clock.pending()).toBe(0);
    expect(mounted.onDone).not.toHaveBeenCalled();
  });

  it("a stop during the start render ends the run without onError", async () => {
    const mounted = mount();

    const started = mounted.result.current.start(SETTINGS);
    expect(mounted.result.current.stop()).toBeNull();
    await started;

    expect(mounted.client.stopped).toBe(true);
    expect(mounted.onError).not.toHaveBeenCalled();
  });

  it("a rejected key frame calls onError once and ends the flight", async () => {
    const mounted = mount({}, (request) => request.view !== VIEW);
    await flyOneMove(mounted);

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.onError.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(mounted.client.stopped).toBe(true);
    expect(mounted.onDone).not.toHaveBeenCalled();
  });

  it("a rejected start frame calls onError once and ends the client", async () => {
    const mounted = mount({}, (request) => request.view === VIEW);

    await mounted.result.current.start(SETTINGS);
    await settle();

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.client.stopped).toBe(true);
    expect(mounted.clock.pending()).toBe(0);
  });

  it("with no Worker in the browser, start calls onError once with the cause", async () => {
    vi.stubGlobal("Worker", undefined);
    // The production client, so the missing Worker is the one a browser would hit.
    const mounted = mount({ createClient: () => createFlightClient() });

    await mounted.result.current.start(SETTINGS);
    await settle();

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect((mounted.onError.mock.calls[0][0] as Error).message).toContain("Worker");
  });

  it("start with no canvas calls onError and renders nothing", async () => {
    const mounted = mount({ canvas: { current: null } });

    await mounted.result.current.start(SETTINGS);

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.client.requests).toHaveLength(0);
  });

  it("a canvas with no 2d context calls onError once and ends the flight", async () => {
    const mounted = mount({ canvas: canvasRef(null) });

    await startAndDrawFirstFrame(mounted);

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect((mounted.onError.mock.calls[0][0] as Error).message).toBe("the flight canvas has no 2d context");
    expect(mounted.client.stopped).toBe(true);
    expect(mounted.clock.pending()).toBe(0);
  });

  it("a drawImage that throws calls onError once with that error and ends the flight", async () => {
    const thrown = new Error("drawImage refused");
    const mounted = mount({ canvas: canvasRef({ globalAlpha: 1, drawImage: () => { throw thrown; } }) });

    await startAndDrawFirstFrame(mounted);

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.onError.mock.calls[0][0]).toBe(thrown);
    expect(mounted.client.stopped).toBe(true);
    expect(mounted.clock.pending()).toBe(0);
  });

  it("a frameSource that throws calls onError once with that error and ends the flight", async () => {
    const thrown = new Error("no picture for the frame");
    const mounted = mount({ frameSource: () => { throw thrown; } });

    await startAndDrawFirstFrame(mounted);

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.onError.mock.calls[0][0]).toBe(thrown);
    expect(mounted.client.stopped).toBe(true);
    expect(mounted.clock.pending()).toBe(0);
  });

  it("the default frame source with no 2d context calls onError with the reason", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const clock = fakeClock();
    const client = fakeClient();
    const onError = vi.fn();
    const canvas = canvasRef({ globalAlpha: 1, drawImage: () => undefined });
    // No frameSource key at all: an explicit undefined would replace the default.
    const { result } = renderHook(() =>
      useFlight({
        canvas,
        onDone: vi.fn(),
        onError,
        rng: createRng(7),
        createClient: () => client,
        requestFrame: clock.requestFrame,
        cancelFrame: clock.cancelFrame,
      }),
    );

    await startAndDrawFirstFrame({ result, clock });

    expect(onError).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0][0] as Error).message).toBe("the browser gave no 2d context for a flight frame");
    expect(client.stopped).toBe(true);
    expect(clock.pending()).toBe(0);
  });

  it("a canvas of width 0 calls onError with a RangeError and ends the client", async () => {
    const mounted = mount({ canvas: canvasRef({ globalAlpha: 1, drawImage: () => undefined }, 0) });

    await mounted.result.current.start(SETTINGS);
    await settle();

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.onError.mock.calls[0][0]).toBeInstanceOf(RangeError);
    expect(mounted.client.stopped).toBe(true);
  });

  it("a flight flown to its last key frame calls onDone once with that view and ends the client", async () => {
    const mounted = mount({ speed: "slow" });
    await mounted.result.current.start(SETTINGS);
    await settle();
    // 10 moves of 3 s: the last move ends at 30 s, the eleventh frame.
    for (let i = 0; i <= 10; i++) {
      mounted.clock.frame(i * 3000);
      await settle();
    }

    // The start view plus the 10 key frames: the flight finished at its last key frame.
    expect(mounted.client.requests).toHaveLength(11);
    expect(mounted.onDone).toHaveBeenCalledTimes(1);
    expect(mounted.onDone).toHaveBeenCalledWith(mounted.client.requests[10].view);
    expect(mounted.client.stopped).toBe(true);
    expect(mounted.onError).not.toHaveBeenCalled();
  });

  it("two flights from the same settings and seed request the same views, and another seed different ones", async () => {
    const fly = async (seed: number) => {
      const mounted = mount();
      await mounted.result.current.start({ ...SETTINGS, seed });
      await settle();
      for (let i = 0; i <= 4; i++) {
        mounted.clock.frame(i * 2000);
        await settle();
      }
      const views = mounted.client.requests.map((request) => request.view);
      cleanup();
      return views;
    };

    const first = await fly(1234);
    const second = await fly(1234);
    const other = await fly(5678);

    expect(first.length).toBeGreaterThan(3);
    expect(second).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it("a speed in the settings sets that flight's move length and key-frame count", async () => {
    const mounted = mount({ speed: "fast" });
    await mounted.result.current.start({ ...SETTINGS, speed: "slow" });
    await settle();
    mounted.clock.frame(0);
    await settle();
    expect(mounted.client.requests).toHaveLength(3);

    // A slow move lasts 3 s, not the fast option's 1.5 s.
    mounted.clock.frame(2000);
    await settle();
    expect(mounted.client.requests).toHaveLength(3);
    mounted.clock.frame(3000);
    await settle();
    expect(mounted.client.requests).toHaveLength(4);

    // Slow: 10 moves of 3 s each, so the start view plus 10 key frames.
    for (let i = 2; i <= 10; i++) {
      mounted.clock.frame(i * 3000);
      await settle();
    }
    expect(mounted.client.requests).toHaveLength(11);
    expect(mounted.onDone).toHaveBeenCalledTimes(1);
    expect(mounted.onError).not.toHaveBeenCalled();
  });
});
