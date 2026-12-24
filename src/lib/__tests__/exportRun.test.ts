import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import type { FractalConfig } from "../../types/fractal";
import { createExportRunner, type ExportState } from "../exportRun";
import { EXPORT_FAILED_MESSAGE } from "../exportSize";

const config = { width: 400, height: 300 } as FractalConfig;
const errorState = { kind: "error", text: EXPORT_FAILED_MESSAGE } as const;
const running = { kind: "running", progress: 0 } as const;
const idle = { kind: "idle" } as const;

// The renderer sets the clock to each [at, progress] before reporting it.
// The save resolves true unless the test asks for false, rejection or a hold.
function fakes(
  reports: [number, number][] = [],
  saveOutcome: boolean | "hold" | "reject" = true,
  failure: "canvas" | "renderer" | "render" | null = null,
) {
  let time = 0;
  let finishSave: (saved: boolean | "reject") => void = () => {};
  let markSaveCalled: () => void = () => {};
  const saveCalled = new Promise<void>((resolve) => (markSaveCalled = resolve));
  const states: ExportState[] = [];
  // The canvas size each state was set at, to see the release before idle.
  const sizesAtState: string[] = [];
  const canvases: { width: number; height: number }[] = [];
  const saves: [unknown, string, string][] = [];
  const runner = createExportRunner({
    createCanvas: () => {
      if (failure === "canvas") throw new Error("no canvas");
      const canvas = { width: 0, height: 0 };
      canvases.push(canvas);
      return canvas;
    },
    save: async (canvas, name) => {
      saves.push([canvas, name, `${canvas.width}x${canvas.height}`]);
      markSaveCalled();
      if (saveOutcome === "hold") {
        return new Promise<boolean>((resolve, reject) => {
          finishSave = (s) => (s === "reject" ? reject(new Error("save failed")) : resolve(s));
        });
      }
      if (saveOutcome === "reject") throw new Error("save failed");
      return saveOutcome;
    },
    setState: (state) => {
      states.push(state);
      const canvas = canvases[0];
      sizesAtState.push(canvas ? `${canvas.width}x${canvas.height}` : "none");
    },
    now: () => time,
  });
  const createRenderer = () => {
    if (failure === "renderer") throw new Error("no renderer");
    return {
      async renderFractal(_: FractalConfig, onProgress: (n: number) => void) {
        if (failure === "render") throw new Error("render failed");
        for (const [at, progress] of reports) {
          time = at;
          onProgress(progress);
        }
      },
      cancelRender() {},
    };
  };
  return {
    runner,
    createRenderer,
    states,
    sizesAtState,
    canvases,
    saves,
    saveCalled,
    finishSave: (saved: boolean | "reject") => finishSave(saved),
  };
}

// A runner whose render waits until the test settles it. Each run gets its own render.
function held() {
  const states: ExportState[] = [];
  const saves: unknown[] = [];
  const canvases: { width: number; height: number }[] = [];
  const renders: { progress: (n: number) => void; resolve: () => void; reject: (e: Error) => void }[] = [];
  let canceled = 0;
  const runner = createExportRunner({
    createCanvas: () => { const canvas = { width: 0, height: 0 }; canvases.push(canvas); return canvas; },
    save: async (canvas) => { saves.push(canvas); return true; },
    setState: (state) => states.push(state),
    now: () => 1000, // A progress report would be due if the run were current.
  });
  const createRenderer = () => ({
    renderFractal(_: FractalConfig, progress: (n: number) => void) {
      return new Promise<void>((resolve, reject) => renders.push({ progress, resolve: () => resolve(), reject }));
    },
    cancelRender() { canceled++; },
  });
  return { runner, createRenderer, states, saves, canvases, renders, canceled: () => canceled };
}

afterEach(() => vi.restoreAllMocks());

describe("createExportRunner", () => {
  it("saves under the job's name, releases the canvas and ends idle", async () => {
    const { runner, createRenderer, states, sizesAtState, canvases, saves } =
      fakes();

    await runner.run({ config, name: "view_4x.png", createRenderer });

    // Saved at the config's size, before the canvas is shrunk to nothing.
    expect(saves).toEqual([[canvases[0], "view_4x.png", "400x300"]]);
    expect(canvases[0]).toEqual({ width: 0, height: 0 });
    expect(states).toEqual([
      { kind: "running", progress: 0 },
      { kind: "idle" },
    ]);
    // Idle is only set once the canvas has already been released.
    expect(sizesAtState).toEqual(["400x300", "0x0"]);
  });

  it("releases the canvas and ends idle only after save settles", async () => {
    const {
      runner,
      createRenderer,
      states,
      sizesAtState,
      canvases,
      saves,
      saveCalled,
      finishSave,
    } = fakes([], "hold");

    const run = runner.run({ config, name: "view.png", createRenderer });
    await saveCalled;
    expect(saves).toHaveLength(1);

    // While the save is unsettled nothing is released and the run is not idle.
    expect(canvases[0]).toEqual({ width: 400, height: 300 });
    expect(states).toEqual([{ kind: "running", progress: 0 }]);

    finishSave(true);
    await run;

    expect(canvases[0]).toEqual({ width: 0, height: 0 });
    expect(sizesAtState.at(-1)).toBe("0x0");
    expect(states.at(-1)).toEqual({ kind: "idle" });
  });

  it.each([
    ["canvas creation", true, "canvas", ["none"]],
    ["renderer creation", true, "renderer", ["0x0"]],
    ["render", true, "render", ["400x300", "0x0"]],
    ["a declined save", false, null, ["400x300", "0x0"]],
    ["a rejecting save", "reject", null, ["400x300", "0x0"]],
  ] as const)(
    "sets the error state and releases any canvas when %s fails",
    async (_label, saveOutcome, failure, sizes) => {
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      const { runner, createRenderer, states, sizesAtState, canvases } = fakes(
        [],
        saveOutcome,
        failure,
      );

      await expect(
        runner.run({ config, name: "view.png", createRenderer }),
      ).resolves.toBeUndefined();

      expect(states.at(-1)).toEqual(errorState);
      expect(sizesAtState).toEqual(sizes);
      if (failure !== "canvas") {
        expect(canvases[0]).toEqual({ width: 0, height: 0 });
      }
      expect(errorLog).toHaveBeenCalledTimes(failure === "render" ? 1 : 0);
    },
  );

  it("types the save dependency to resolve a boolean", () => {
    expectTypeOf<
      Parameters<typeof createExportRunner>[0]["save"]
    >().returns.toEqualTypeOf<Promise<boolean>>();
  });

  it("shows progress at most once per 250 ms", async () => {
    // 100, 300 and 499 fall inside an interval; 250 and 500 are a full one apart.
    const { runner, createRenderer, states } = fakes([
      [100, 0.1],
      [250, 0.2],
      [300, 0.3],
      [499, 0.4],
      [500, 0.5],
    ]);

    await runner.run({ config, name: "view.png", createRenderer });

    expect(states).toEqual([
      { kind: "running", progress: 0 },
      { kind: "running", progress: 0.2 },
      { kind: "running", progress: 0.5 },
      { kind: "idle" },
    ]);
  });

  it.each(["resolve", "reject"] as const)(
    "cancel during a render stops it, releases the canvas, ends idle and ignores %s",
    async (settle) => {
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      const h = held();
      const run = h.runner.run({ config, name: "view.png", createRenderer: h.createRenderer });
      h.runner.cancel();

      expect(h.canceled()).toBe(1);
      expect(h.canvases[0]).toEqual({ width: 0, height: 0 });
      expect(h.states).toEqual([running, idle]);

      h.renders[0].progress(0.5); // Due if the run were current.
      if (settle === "resolve") h.renders[0].resolve();
      else h.renders[0].reject(new Error("render failed"));
      await run;

      expect(h.saves).toEqual([]);
      expect(h.states).toEqual([running, idle]);
      expect(errorLog).not.toHaveBeenCalled();
    },
  );

  it.each([true, false, "reject"] as const)(
    "cancel during the save ends idle with the canvas released and ignores a save settling %s",
    async (outcome) => {
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      const f = fakes([], "hold");
      const run = f.runner.run({ config, name: "view.png", createRenderer: f.createRenderer });
      await f.saveCalled;
      f.runner.cancel();

      expect(f.canvases[0]).toEqual({ width: 0, height: 0 });
      expect(f.sizesAtState.at(-1)).toBe("0x0");
      expect(f.states.at(-1)).toEqual(idle);
      const settled = f.states.length;

      f.finishSave(outcome);
      await run;
      expect(f.states).toHaveLength(settled);
      expect(f.states.at(-1)).toEqual(idle);
      expect(errorLog).not.toHaveBeenCalled();
    },
  );

  it("leaves a newer export running when a canceled run then rejects", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = held();
    const first = h.runner.run({ config, name: "one.png", createRenderer: h.createRenderer });
    h.runner.cancel();
    const second = h.runner.run({ config, name: "two.png", createRenderer: h.createRenderer });

    h.renders[0].reject(new Error("render failed"));
    await first;
    expect(h.canvases[1]).toEqual({ width: 400, height: 300 });
    expect(h.states.at(-1)).toEqual(running);
    expect(errorLog).not.toHaveBeenCalled();

    h.renders[1].resolve();
    await second;
    expect(h.saves).toEqual([h.canvases[1]]);
    expect(h.states.at(-1)).toEqual(idle);
  });

  it("stop() releases without setState, and a run after stop() works", async () => {
    const h = held();
    const first = h.runner.run({ config, name: "one.png", createRenderer: h.createRenderer });
    h.runner.stop();

    expect(h.canceled()).toBe(1);
    expect(h.canvases[0]).toEqual({ width: 0, height: 0 });
    expect(h.states).toEqual([running]);

    h.renders[0].resolve();
    await first;
    expect(h.saves).toEqual([]);
    expect(h.states).toEqual([running]);

    const second = h.runner.run({ config, name: "two.png", createRenderer: h.createRenderer });
    h.renders[1].resolve();
    await second;
    expect(h.saves).toEqual([h.canvases[1]]);
    expect(h.states).toEqual([running, running, idle]);
  });
});
