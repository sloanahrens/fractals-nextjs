import { describe, expect, it } from "vitest";

import type { FractalConfig } from "../../types/fractal";
import { createExportRunner, type ExportState } from "../exportRun";

const config = { width: 400, height: 300 } as FractalConfig;

// The renderer sets the clock to each [at, progress] before reporting it.
function fakes(reports: [number, number][] = []) {
  let time = 0;
  const states: ExportState[] = [];
  const canvases: { width: number; height: number }[] = [];
  const saves: [unknown, string, string][] = [];
  const runner = createExportRunner({
    createCanvas: () => (
      canvases.push({ width: 0, height: 0 }),
      canvases.at(-1)!
    ),
    save: async (canvas, name) =>
      void saves.push([canvas, name, `${canvas.width}x${canvas.height}`]),
    setState: (state) => states.push(state),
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
  return { runner, createRenderer, states, canvases, saves };
}

describe("createExportRunner", () => {
  it("saves under the job's name, releases the canvas and ends idle", async () => {
    const { runner, createRenderer, states, canvases, saves } = fakes();

    await runner.run({ config, name: "view_4x.png", createRenderer });

    // Saved at the config's size, before the canvas is shrunk to nothing.
    expect(saves).toEqual([[canvases[0], "view_4x.png", "400x300"]]);
    expect(canvases[0]).toEqual({ width: 0, height: 0 });
    expect(states).toEqual([
      { kind: "running", progress: 0 },
      { kind: "idle" },
    ]);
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
