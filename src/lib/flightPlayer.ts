/**
 * Flies one fractal through key frames: each move takes its speed's seconds, the
 * next key frame is requested as a move starts, and a late one holds the move
 * at t=1 until it arrives. A flight can be paused, resumed, stopped and sped up;
 * a key frame that fails to render ends it through `onError`. Every dependency
 * is injected; no browser API here.
 */
import type { FractalKind } from "../types/fractal";
import { type FlightCamera, cameraAt, viewAt } from "./flightCamera";
import type { Heading } from "./flightPath";
import type { Rng, WanderView } from "./wander";

/** Seconds per move at each speed. */
export const FLIGHT_SPEEDS = { slow: 3, medium: 2, fast: 1.5 };
export type FlightSpeed = keyof typeof FLIGHT_SPEEDS;
export const DEFAULT_FLIGHT_SPEED: FlightSpeed = "medium";
export const KEY_FRAME_SECONDS = FLIGHT_SPEEDS[DEFAULT_FLIGHT_SPEED];
export const FLIGHT_SECONDS = 45;
export const KEY_FRAMES = Math.round(FLIGHT_SECONDS / KEY_FRAME_SECONDS);

export interface FlightKey { view: WanderView; heading: Heading; }
export interface FlightFrame<P> extends FlightKey { picture: P; }

export interface FlightControl {
  /** Stops the frame clock and returns the view on screen: the drawn camera's
   * view during a move, otherwise the current key view; a repeat pause agrees. */
  pause: () => WanderView;
  /** Continues a paused move from the point it stopped. */
  resume: () => void;
  /** Ends the flight. Later answers and rejections are ignored. */
  stop: () => void;
  /** Applies from the next move; the move in progress keeps its speed. */
  setSpeed: (speed: FlightSpeed) => void;
}

export interface FlightPlayerOptions<P> {
  start: FlightFrame<P>;
  kind: FractalKind;
  width: number;
  height: number;
  /** Defaults to `DEFAULT_FLIGHT_SPEED`. The key-frame count is fixed by this speed. */
  speed?: FlightSpeed;
  nextKeyView: (current: WanderView, heading: Heading, kind: FractalKind, rng: Rng) => FlightKey | null;
  rng: Rng;
  render: (view: WanderView) => Promise<P>;
  draw: (from: P, to: P, camera: FlightCamera) => void;
  requestFrame: (callback: (time: number) => void) => number;
  cancelFrame: (handle: number) => void;
  onDone: (lastView: WanderView) => void;
  /** Called once with the reason a key frame failed to render; the flight stops. */
  onError: (error: unknown) => void;
}

function assertSpeed(speed: string): void {
  if (!Object.keys(FLIGHT_SPEEDS).includes(speed)) {
    throw new RangeError(`unknown flight speed "${speed}"; expected slow, medium or fast`);
  }
}

/** Fly one fractal and return the control that pauses, resumes, stops or speeds it. */
export function playFlight<P>(options: FlightPlayerOptions<P>): FlightControl {
  const { start, kind, width, height, nextKeyView, rng, render, draw, requestFrame, cancelFrame, onDone, onError } = options;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError("width and height must be positive finite numbers");
  }
  const v = start.view;
  if (!Number.isFinite(v.centerX) || !Number.isFinite(v.centerY) || !Number.isFinite(v.zoom) || v.zoom <= 0) {
    throw new RangeError("the start view must have finite centers and a positive finite zoom");
  }
  const startSpeed = options.speed === undefined ? DEFAULT_FLIGHT_SPEED : options.speed;
  assertSpeed(startSpeed);

  const keyFrames = Math.round(FLIGHT_SECONDS / FLIGHT_SPEEDS[startSpeed]);
  let speed: FlightSpeed = startSpeed;
  let moveMs = 0;
  let phase: "waiting" | "moving" | "holding" | "done" = "waiting";
  let current = start;
  let from = start;
  let to: FlightFrame<P> | null = null;
  let ready: FlightFrame<P> | null = null;
  let moveStart = 0;
  let lastTime = 0;
  let pausedElapsed: number | null = null;
  let paused = false;
  let shownView = start.view;
  let reached = 0;
  let requested = 0;
  let noMore = false;
  let handle: number | null = null;

  const cancelClock = () => { if (handle !== null) { cancelFrame(handle); handle = null; } };
  const finish = (lastView: WanderView) => {
    phase = "done";
    cancelClock();
    onDone(lastView);
  };
  const fail = (error: unknown) => {
    if (phase === "done") return;
    phase = "done";
    cancelClock();
    onError(error);
  };
  const schedule = () => { if (phase !== "done" && !paused && handle === null) handle = requestFrame(tick); };
  const requestNext = (after: FlightKey) => {
    if (requested >= keyFrames) return;
    const next = nextKeyView(after.view, after.heading, kind, rng);
    if (next === null) { noMore = true; return; }
    requested += 1;
    const key: FlightKey = { view: next.view, heading: next.heading };
    render(key.view).then((picture) => { if (phase !== "done") ready = { ...key, picture }; }, fail);
  };
  const beginMove = (frame: FlightFrame<P>, time: number) => {
    from = current;
    to = frame;
    moveStart = time;
    moveMs = FLIGHT_SPEEDS[speed] * 1000;
    phase = "moving";
    requestNext(frame);
  };
  const drawFrame = (frame: FlightFrame<P>, camera: FlightCamera) => {
    shownView = viewAt(from.view, camera, width, height);
    draw(from.picture, frame.picture, camera);
  };

  const tick = (time: number) => {
    handle = null;
    if (phase === "done" || paused) return;
    lastTime = time;
    if (pausedElapsed !== null) { moveStart = time - pausedElapsed; pausedElapsed = null; }
    if (phase === "waiting" || phase === "holding") {
      if (ready !== null) {
        const next = ready;
        ready = null;
        beginMove(next, time);
        drawFrame(next, cameraAt(from.view, next.view, 0, width, height));
      } else if (phase === "holding" && to !== null) {
        drawFrame(to, cameraAt(from.view, to.view, 1, width, height));
      }
    } else if (phase === "moving" && to !== null) {
      const t = (time - moveStart) / moveMs;
      drawFrame(to, cameraAt(from.view, to.view, t, width, height));
      if (t >= 1) {
        current = to;
        reached += 1;
        if (reached >= keyFrames || noMore) { finish(current.view); return; }
        if (ready !== null) { const next = ready; ready = null; beginMove(next, time); }
        else phase = "holding";
      }
    }
    schedule();
  };

  const pause = (): WanderView => {
    if (phase !== "done" && !paused) {
      paused = true;
      if (phase === "moving") pausedElapsed = lastTime - moveStart;
      cancelClock();
    }
    return phase === "moving" ? shownView : current.view;
  };
  const resume = () => {
    if (!paused) return;
    paused = false;
    schedule();
  };
  const stop = () => {
    if (phase === "done") return;
    phase = "done";
    cancelClock();
  };
  const setSpeed = (next: FlightSpeed) => {
    assertSpeed(next);
    speed = next;
  };

  schedule();
  requestNext(start);
  if (noMore) finish(start.view);
  return { pause, resume, stop, setSpeed };
}
