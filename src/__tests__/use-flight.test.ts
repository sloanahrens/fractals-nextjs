// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type FlightSettings, type UseFlightOptions, useFlight } from "../components/ui/useFlight";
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
  return { ref: { current: { width: WIDTH, height: HEIGHT, getContext: () => context } as unknown as HTMLCanvasElement }, draws };
}

// Lets the flight's promise callbacks run before the test reads its state.
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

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

describe("useFlight", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("start renders the start view, then draws each move as the clock advances", async () => {
    const { result, clock, client, draws } = mount();
    await result.current.start(SETTINGS);
    await settle();
    expect(client.requests.map((request) => request.view)).toEqual([VIEW, client.requests[1].view]);
    expect(draws).toEqual([]);

    clock.frame(0);
    expect(draws[0]).toEqual({ source: { frame: 1 }, args: [0, 0, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT], alpha: 1 });
    clock.frame(1000);
    const camera = cameraAt(VIEW, client.requests[1].view, 0.5, WIDTH, HEIGHT);
    expect(draws.at(-1)?.args.slice(0, 4)).toEqual([camera.sx, camera.sy, camera.sw, camera.sh]);
  });

  it("pause returns the last key view shown, and resume flies on", async () => {
    const mounted = mount();
    await flyOneMove(mounted);
    const drawn = mounted.draws.length;

    expect(mounted.result.current.pause()).toEqual(mounted.client.requests[1].view);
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

    expect(mounted.result.current.stop()).toEqual(mounted.client.requests[1].view);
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

  it("with no Worker in the browser, start calls onError once", async () => {
    vi.stubGlobal("Worker", undefined);
    // The production client, so the missing Worker is the one a browser would hit.
    const mounted = mount({ createClient: () => createFlightClient() });

    await mounted.result.current.start(SETTINGS);
    await settle();

    expect(mounted.onError).toHaveBeenCalledTimes(1);
  });

  it("start with no canvas calls onError and renders nothing", async () => {
    const mounted = mount({ canvas: { current: null } });

    await mounted.result.current.start(SETTINGS);

    expect(mounted.onError).toHaveBeenCalledTimes(1);
    expect(mounted.client.requests).toHaveLength(0);
  });
});
