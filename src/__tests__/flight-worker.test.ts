// The flight worker module run as the worker runs it: one good request and one refused one.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FrameRequest } from "../lib/flightFrame";

const postMessage = vi.fn();
type WorkerScope = { onmessage: (event: { data: FrameRequest }) => void };
let scope: WorkerScope;
const request = (overrides: Partial<FrameRequest>): FrameRequest => ({
  id: 7,
  type: "mandelbrot",
  variant: "",
  view: { centerX: -0.5, centerY: 0, zoom: 1 },
  width: 4,
  height: 3,
  scheme: "classic",
  reverse: false,
  shift: 0,
  ...overrides,
});

beforeAll(async () => {
  vi.stubGlobal("self", { postMessage });
  await import("../lib/flightWorker");
  scope = self as unknown as WorkerScope;
});
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  postMessage.mockClear();
});

describe("the flight worker", () => {
  it("posts a 4 by 3 frame with the request's id, and hands its pixels over", () => {
    scope.onmessage({ data: request({}) });

    expect(postMessage).toHaveBeenCalledTimes(1);
    const [frame, transfer] = postMessage.mock.calls[0];
    expect(frame.id).toBe(7);
    expect(frame.pixels).toHaveLength(48);
    expect(transfer).toHaveLength(1);
    expect(transfer[0]).toBe(frame.pixels.buffer);
  });

  it("answers a refused request with its id and the error, and no transfer list", () => {
    scope.onmessage({ data: request({ id: 8, type: "no-such-fractal" }) });

    expect(postMessage).toHaveBeenCalledTimes(1);
    const args = postMessage.mock.calls[0];
    expect(args).toHaveLength(1);
    expect(args[0]).toEqual({ id: 8, error: expect.stringContaining("no-such-fractal") });
  });
});
