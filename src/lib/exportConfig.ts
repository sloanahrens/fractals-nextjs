/**
 * The render config a PNG export draws: the job's frame and size, the page's
 * settings, and the orbit trap when one is on.
 */
import type {
  ColorOptions,
  ColorScheme,
  FractalBounds,
  FractalConfig,
  TrapShape,
} from "../types/fractal";

export function exportConfig(
  job: { bounds: FractalBounds; width: number; height: number },
  settings: {
    maxIterations: number;
    colorScheme: ColorScheme;
    colorOptions: ColorOptions;
    trap: TrapShape | null;
  },
): FractalConfig {
  return {
    bounds: job.bounds,
    maxIterations: settings.maxIterations,
    width: job.width,
    height: job.height,
    colorScheme: settings.colorScheme,
    colorOptions: settings.colorOptions,
    ...(settings.trap ? { trap: settings.trap } : {}),
  };
}
