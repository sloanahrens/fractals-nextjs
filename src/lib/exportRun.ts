/**
 * A PNG export run: draw a picture on a canvas of its own, save it, and hand the
 * canvas back. Every input is passed in, so a test drives a run with fakes.
 */
import type { FractalConfig } from "../types/fractal";
import { exportProgressDue } from "./exportSize";

/** What the Download PNG panel is doing. */
export type ExportState =
  | { kind: "idle" }
  | { kind: "running"; progress: number }
  | { kind: "error"; text: string };

export type ExportCanvas = { width: number; height: number };

type Progress = (value: number) => void;

export type ExportRenderer = {
  renderFractal(config: FractalConfig, onProgress: Progress): Promise<void>;
  cancelRender(): void;
};

/**
 * The runner for PNG exports. A run reports progress no more often than
 * `exportProgressDue` allows, saves the picture, then shrinks the canvas to
 * nothing and ends idle. When the browser declines the save, the run resolves
 * without releasing the canvas or ending idle.
 */
export function createExportRunner<C extends ExportCanvas>(deps: {
  createCanvas: () => C;
  /** Resolves true once the file is saved, and false when the browser declined. */
  save: (canvas: C, name: string) => Promise<boolean>;
  setState: (state: ExportState) => void;
  /** Milliseconds. */
  now: () => number;
}) {
  const { createCanvas, save, setState, now } = deps;

  return {
    async run(job: {
      config: FractalConfig;
      name: string;
      createRenderer: (canvas: C) => ExportRenderer;
    }): Promise<void> {
      const { config, name } = job;
      const canvas = createCanvas();
      canvas.width = config.width;
      canvas.height = config.height;
      const renderer = job.createRenderer(canvas);

      // Zero means never reported, as exportProgressDue takes it.
      let reportedAt = 0;
      setState({ kind: "running", progress: 0 });

      await renderer.renderFractal(config, (progress) => {
        const at = now();
        if (!exportProgressDue(at, reportedAt)) return;

        reportedAt = at;
        setState({ kind: "running", progress });
      });

      const saved = await save(canvas, name);
      if (!saved) return;

      // Shrinking the canvas is what frees its copy of the picture.
      canvas.width = 0;
      canvas.height = 0;
      setState({ kind: "idle" });
    },
  };
}
