import { describe, expect, expectTypeOf, it } from "vitest";

import type { FractalConfig } from "../../types/fractal";
import { createExportRunner, type ExportState } from "../exportRun";

const config = { width: 400, height: 300 } as FractalConfig;

// The renderer sets the clock to each [at, progress] before reporting it.
// The save resolves true unless the test asks for false or holds it open.
function fakes(
  reports: [number, number][] = [],
  saveOutcome: boolean | "hold" = true,
) {
  let time = 0;
  let finishSave: (saved: boolean) => void = () => {};
  let markSaveCalled: () => void = () => {};
  const saveCalled = new Promise<void>((resolve) => (markSaveCalled = resolve));
  const states: ExportState[] = [];
  // The canvas size each state was set at, to see the release before idle.
  const sizesAtState: string[] = [];
  const canvases: { width: number; height: number }[] = [];
  const saves: [unknown, string, string][] = [];
  const runner = createExportRunner({
    createCanvas: () => {
      const canvas = { width: 0, height: 0 };
      canvases.push(canvas);
      return canvas;
    },
    save: async (canvas, name) => {
      saves.push([canvas, name, `${canvas.width}x${canvas.height}`]);
      markSaveCalled();
      if (saveOutcome === "hold") {
        return new Promise<boolean>((resolve) => (finishSave = resolve));
      }
      return saveOutcome;
    },
    setState: (state) => {
      states.push(state);
      const canvas = canvases[0];
      sizesAtState.push(canvas ? `${canvas.width}x${canvas.height}` : "none");
    },
    now: () => time,
  });
  const createRenderer = () => ({
    async renderFractal(_: FractalConfig, onProgress: (n: number) => void) {
      for (const [at, progress] of reports) {
        time = at;
        onProgress(progress);
      }
    },
    cancelRender() {},
  });
  return {
    runner,
    createRenderer,
    states,
    sizesAtState,
    canvases,
    saves,
    saveCalled,
    finishSave: (saved: boolean) => finishSave(saved),
  };
}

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

  it("resolves without releasing the canvas or ending idle when the save is declined", async () => {
    const { runner, createRenderer, states, canvases, saves } = fakes(
      [],
      false,
    );

    await runner.run({ config, name: "view.png", createRenderer });

    expect(saves).toHaveLength(1);
    expect(canvases[0]).toEqual({ width: 400, height: 300 });
    expect(states).toEqual([{ kind: "running", progress: 0 }]);
  });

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
});
