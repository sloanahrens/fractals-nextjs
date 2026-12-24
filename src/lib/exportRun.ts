/**
 * A PNG export run: draw a picture on a canvas of its own, save it, and hand the
 * canvas back. Every input is passed in, so a test drives a run with fakes.
 */
import type { FractalConfig } from "../types/fractal";
import { EXPORT_FAILED_MESSAGE, exportProgressDue } from "./exportSize";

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
 * nothing and ends idle. A canvas or renderer that cannot be made, a render
 * that rejects, and a save the browser declines or rejects each release any
 * canvas and end in the error state; the run still resolves.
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

  // Shrinking the canvas is what frees its copy of the picture.
  const release = (canvas: C) => {
    canvas.width = 0;
    canvas.height = 0;
  };
  const fail = (canvas: C | null) => {
    if (canvas) release(canvas);
    setState({ kind: "error", text: EXPORT_FAILED_MESSAGE });
  };

  return {
    async run(job: {
      config: FractalConfig;
      name: string;
      createRenderer: (canvas: C) => ExportRenderer;
    }): Promise<void> {
      const { config, name } = job;
      let canvas: C | null = null;
      let renderer: ExportRenderer;
      try {
        canvas = createCanvas();
        canvas.width = config.width;
        canvas.height = config.height;
        renderer = job.createRenderer(canvas);
      } catch {
        fail(canvas);
        return;
      }

      // Zero means never reported, as exportProgressDue takes it.
      let reportedAt = 0;
      setState({ kind: "running", progress: 0 });

      try {
        await renderer.renderFractal(config, (progress) => {
          const at = now();
          if (!exportProgressDue(at, reportedAt)) return;

          reportedAt = at;
          setState({ kind: "running", progress });
        });
      } catch (error) {
        console.error("Error rendering export:", error);
        fail(canvas);
        return;
      }

      // A rejected save is a failed export, like a declined one.
      const saved = await save(canvas, name).catch(() => false);
      if (!saved) {
        fail(canvas);
        return;
      }

      release(canvas);
      setState({ kind: "idle" });
    },
  };
}
