/**
 * Flies one fractal through key frames: each move takes KEY_FRAME_SECONDS, the
 * next key frame is requested as a move starts, and a late one holds the move
 * at t=1 until it arrives. Every dependency is injected; no browser API here.
 */
import type { FractalKind } from "../types/fractal";
import { type FlightCamera, cameraAt } from "./flightCamera";
import type { Heading } from "./flightPath";
import type { Rng, WanderView } from "./wander";

export const KEY_FRAME_SECONDS = 2;
export const FLIGHT_SECONDS = 45;
export const KEY_FRAMES = Math.round(FLIGHT_SECONDS / KEY_FRAME_SECONDS);

export interface FlightKey { view: WanderView; heading: Heading; }
export interface FlightFrame<P> extends FlightKey { picture: P; }

export interface FlightPlayerOptions<P> {
  start: FlightFrame<P>;
  kind: FractalKind;
  width: number;
  height: number;
  nextKeyView: (current: WanderView, heading: Heading, kind: FractalKind, rng: Rng) => FlightKey | null;
  rng: Rng;
  render: (view: WanderView) => Promise<P>;
  draw: (from: P, to: P, camera: FlightCamera) => void;
  requestFrame: (callback: (time: number) => void) => number;
  cancelFrame: (handle: number) => void;
  onDone: (lastView: WanderView) => void;
}

/** Fly one fractal and call `onDone` when it ends. */
export function playFlight<P>(options: FlightPlayerOptions<P>): void {
  const { start, kind, width, height, nextKeyView, rng, render, draw, requestFrame, cancelFrame, onDone } = options;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError("width and height must be positive finite numbers");
  }
  const v = start.view;
  if (!Number.isFinite(v.centerX) || !Number.isFinite(v.centerY) || !Number.isFinite(v.zoom) || v.zoom <= 0) {
    throw new RangeError("the start view must have finite centers and a positive finite zoom");
  }

  const moveMs = KEY_FRAME_SECONDS * 1000;
  let phase: "waiting" | "moving" | "holding" | "done" = "waiting";
  let current = start;
  let from = start;
  let to: FlightFrame<P> | null = null;
  let ready: FlightFrame<P> | null = null;
  let moveStart = 0;
  let reached = 0;
  let requested = 0;
  let noMore = false;
  let handle: number | null = null;

  const stop = () => { if (handle !== null) { cancelFrame(handle); handle = null; } };
  const finish = (lastView: WanderView) => {
    phase = "done";
    stop();
    onDone(lastView);
  };
  const schedule = () => { if (phase !== "done" && handle === null) handle = requestFrame(tick); };
  const requestNext = (after: FlightKey) => {
    if (requested >= KEY_FRAMES) return;
    const next = nextKeyView(after.view, after.heading, kind, rng);
    if (next === null) { noMore = true; return; }
    requested += 1;
    const key: FlightKey = { view: next.view, heading: next.heading };
    render(key.view).then((picture) => { ready = { ...key, picture }; });
  };
  const beginMove = (frame: FlightFrame<P>, time: number) => {
    from = current;
    to = frame;
    moveStart = time;
    phase = "moving";
    requestNext(frame);
  };

  const tick = (time: number) => {
    handle = null;
    if (phase === "waiting" || phase === "holding") {
      if (ready !== null) {
        const next = ready;
        ready = null;
        beginMove(next, time);
        draw(from.picture, next.picture, cameraAt(from.view, next.view, 0, width, height));
      } else if (phase === "holding" && to !== null) {
        draw(from.picture, to.picture, cameraAt(from.view, to.view, 1, width, height));
      }
    } else if (phase === "moving" && to !== null) {
      const t = (time - moveStart) / moveMs;
      draw(from.picture, to.picture, cameraAt(from.view, to.view, t, width, height));
      if (t >= 1) {
        current = to;
        reached += 1;
        if (reached >= KEY_FRAMES || noMore) { finish(current.view); return; }
        if (ready !== null) { const next = ready; ready = null; beginMove(next, time); }
        else phase = "holding";
      }
    }
    schedule();
  };

  schedule();
  requestNext(start);
  if (noMore) finish(start.view);
}
