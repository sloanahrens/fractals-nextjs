"use client";

import { type RefObject, useCallback, useEffect, useMemo, useRef } from "react";

import type { FlightCamera } from "../../lib/flightCamera";
import { createFlightClient, type FlightClient } from "../../lib/flightClient";
import type { Frame, FrameRequest } from "../../lib/flightFrame";
import { type Heading, nextKeyView } from "../../lib/flightPath";
import { DEFAULT_FLIGHT_SPEED, type FlightControl, type FlightSpeed, playFlight } from "../../lib/flightPlayer";
import { resolveFractalKind } from "../../lib/fractalTypes";
import { seededRng } from "../../lib/seededRng";
import type { Rng, WanderView } from "../../lib/wander";
import type { ColorScheme, TrapShape } from "../../types/fractal";

/** What a flight starts from, and the settings each key frame is drawn with. */
export interface FlightSettings {
  view: WanderView;
  heading?: Heading; // defaults to east
  type: string; // a FRACTAL_TYPES id
  variant: string;
  scheme: ColorScheme;
  reverse: boolean;
  shift: number;
  trap?: TrapShape;
  seed?: number; // replays the same key views from the same start
  speed?: FlightSpeed; // the speed the flight starts at, which fixes its key-frame count
}

export interface UseFlightOptions {
  canvas: RefObject<HTMLCanvasElement | null>; // laid over the fractal canvas
  speed?: FlightSpeed; // applies from the next move
  onDone: (lastView: WanderView) => void;
  onError: (error: unknown) => void; // a key frame would not render, or the canvas cannot be drawn
  createClient?: () => FlightClient; // default: a flight worker
  requestFrame?: (callback: (time: number) => void) => number; // default: requestAnimationFrame
  cancelFrame?: (handle: number) => void; // default: cancelAnimationFrame
  rng?: Rng; // default: Math.random
  frameSource?: (frame: Frame) => CanvasImageSource; // default: an offscreen canvas
}

export interface FlightHandle {
  start: (settings: FlightSettings) => Promise<void>;
  pause: () => WanderView | null;
  resume: () => void;
  stop: () => WanderView | null;
}

// One flight: its client, its clock once the start frame has rendered, and whether it is over.
type Run = { client: FlightClient; control: FlightControl | null; over: boolean };

function endRun(run: Run): void {
  run.over = true;
  run.control?.stop();
  run.client.stop();
}

function offscreenSource(frame: Frame): CanvasImageSource {
  const picture = document.createElement("canvas");
  picture.width = frame.width;
  picture.height = frame.height;
  const context = picture.getContext("2d");
  if (context === null) throw new Error("the browser gave no 2d context for a flight frame");
  context.putImageData(new ImageData(frame.pixels as Uint8ClampedArray<ArrayBuffer>, frame.width, frame.height), 0, 0);
  return picture;
}

const DEFAULTS = {
  speed: DEFAULT_FLIGHT_SPEED,
  createClient: () => createFlightClient(),
  requestFrame: (callback: (time: number) => void) => window.requestAnimationFrame(callback),
  cancelFrame: (handle: number) => window.cancelAnimationFrame(handle),
  rng: Math.random,
  frameSource: offscreenSource,
};

/**
 * A flight on a canvas: `start` renders the start view, then `playFlight` draws
 * each move as the frame clock advances. `pause` and `stop` return the last key
 * view fully shown; unmounting ends the flight and terminates its worker.
 */
export function useFlight(options: UseFlightOptions): FlightHandle {
  const latest = useRef(options);
  const run = useRef<Run | null>(null);

  useEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    run.current?.control?.setSpeed(latest.current.speed ?? DEFAULTS.speed);
  }, [options.speed]);
  useEffect(() => () => {
    if (run.current !== null) endRun(run.current);
  }, []);

  const start = useCallback(async (settings: FlightSettings): Promise<void> => {
    const config = { ...DEFAULTS, ...latest.current };
    const rng = settings.seed === undefined ? config.rng : seededRng(settings.seed);
    const speed = settings.speed ?? config.speed;
    if (run.current !== null) endRun(run.current);
    const current: Run = { client: config.createClient(), control: null, over: false };
    run.current = current;

    // A run ends once: a failure or finish after that is ignored.
    const fail = (error: unknown) => {
      if (current.over) return;
      endRun(current);
      latest.current.onError(error);
    };
    const finish = (lastView: WanderView) => {
      if (current.over) return;
      endRun(current);
      latest.current.onDone(lastView);
    };

    try {
      const target = config.canvas.current;
      if (target === null) throw new Error("the flight has no canvas to draw on");
      const { width, height } = target;

      let ids = 0;
      const requestFor = (view: WanderView): FrameRequest => ({
        id: ++ids, type: settings.type, variant: settings.variant, view, width, height,
        scheme: settings.scheme, reverse: settings.reverse, shift: settings.shift, trap: settings.trap,
      });

      const sources = new WeakMap<Frame, CanvasImageSource>();
      const sourceOf = (frame: Frame): CanvasImageSource => {
        if (!sources.has(frame)) sources.set(frame, config.frameSource(frame));
        return sources.get(frame) as CanvasImageSource;
      };
      const draw = (from: Frame, to: Frame, camera: FlightCamera) => {
        try {
          const context = target.getContext("2d");
          if (context === null) throw new Error("the flight canvas has no 2d context");
          context.globalAlpha = 1;
          context.drawImage(sourceOf(from), camera.sx, camera.sy, camera.sw, camera.sh, 0, 0, width, height);
          if (camera.blend > 0) {
            context.globalAlpha = camera.blend;
            context.drawImage(sourceOf(to), camera.dx, camera.dy, camera.dw, camera.dh);
          }
        } catch (error) {
          fail(error);
        }
      };

      const first = await current.client.render(requestFor(settings.view));
      // A stop or an unmount during the render has ended the run: no flight starts.
      if (current.over) return;

      current.control = playFlight({
        start: { view: settings.view, heading: settings.heading ?? { x: 1, y: 0 }, picture: first },
        kind: resolveFractalKind(settings.type, settings.variant), width, height, speed,
        nextKeyView, rng,
        render: (view) => current.client.render(requestFor(view)),
        draw, requestFrame: config.requestFrame, cancelFrame: config.cancelFrame,
        onDone: finish, onError: fail,
      });
    } catch (error) {
      fail(error);
    }
  }, []);

  const pause = useCallback((): WanderView | null => run.current?.control?.pause() ?? null, []);
  const resume = useCallback(() => run.current?.control?.resume(), []);
  const stop = useCallback((): WanderView | null => {
    const current = run.current;
    if (current === null) return null;
    // The control's stop returns nothing, so the last view is read by pausing first.
    const last = current.control?.pause() ?? null;
    endRun(current);
    return last;
  }, []);

  return useMemo(() => ({ start, pause, resume, stop }), [start, pause, resume, stop]);
}
