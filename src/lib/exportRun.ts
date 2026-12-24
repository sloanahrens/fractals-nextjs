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
 * canvas and end in the error state; the run still resolves. `cancel()` stops
 * the current run, releases its canvas and ends idle; `stop()` does the same
 * without setting state, for unmount. A run that settles after either changes
 * nothing.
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

  // Which run is current. Cancel and stop move it on, so a run that settles
  // afterwards belongs to nobody.
  let current = 0;
  let activeCanvas: C | null = null;
  let activeRenderer: ExportRenderer | null = null;

  // Shrinking the canvas is what frees its copy of the picture.
  const release = (canvas: C) => {
    canvas.width = 0;
    canvas.height = 0;
  };
  const clear = () => {
    const canvas = activeCanvas;
    activeCanvas = null;
    activeRenderer = null;
    if (canvas) release(canvas);
  };
  const fail = (canvas: C | null) => {
    if (canvas === activeCanvas) clear();
    else if (canvas) release(canvas);
    setState({ kind: "error", text: EXPORT_FAILED_MESSAGE });
  };
  const cancelRun = (idle: boolean) => {
    current++;
    activeRenderer?.cancelRender();
    clear();
    if (idle) setState({ kind: "idle" });
  };

  return {
    async run(job: {
      config: FractalConfig;
      name: string;
      createRenderer: (canvas: C) => ExportRenderer;
    }): Promise<void> {
      const { config, name } = job;
      const runToken = ++current;
      let canvas: C | null = null;
      let renderer: ExportRenderer;
      try {
        canvas = createCanvas();
        activeCanvas = canvas;
        canvas.width = config.width;
        canvas.height = config.height;
        renderer = job.createRenderer(canvas);
        activeRenderer = renderer;
      } catch {
        fail(canvas);
        return;
      }

      // Zero means never reported, as exportProgressDue takes it.
      let reportedAt = 0;
      setState({ kind: "running", progress: 0 });

      try {
        await renderer.renderFractal(config, (progress) => {
          if (runToken !== current) return;
          const at = now();
          if (!exportProgressDue(at, reportedAt)) return;

          reportedAt = at;
          setState({ kind: "running", progress });
        });
      } catch (error) {
        if (runToken !== current) return;
        console.error("Error rendering export:", error);
        fail(canvas);
        return;
      }

      // A canceled or stopped run has already released its canvas.
      if (runToken !== current) return;

      // A rejected save is a failed export, like a declined one.
      const saved = await save(canvas, name).catch(() => false);
      if (runToken !== current) return;
      if (!saved) {
        fail(canvas);
        return;
      }

      clear();
      setState({ kind: "idle" });
    },
    cancel() {
      cancelRun(true);
    },
    stop() {
      cancelRun(false);
    },
  };
}
