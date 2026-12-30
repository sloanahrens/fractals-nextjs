/**
 * The page's side of the flight worker: sends each {@link FrameRequest} to a
 * worker and resolves it with the frame answering its id. The first request
 * makes the worker; `stop` ends it. A worker error is not tied to one request,
 * so it rejects every waiting request, and the next request makes a new worker.
 */
import type { Frame, FrameRequest } from "./flightFrame";

/** What the worker posts back: the frame, or the error that stopped its request. */
export type FlightAnswer = Frame | { id: number; error: string };

/** The part of a Web Worker the client uses, so a test can stand one in. */
export interface FlightWorker {
  postMessage(request: FrameRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FlightAnswer>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface FlightClient {
  render(request: FrameRequest): Promise<Frame>;
  stop(): void;
}

interface Waiting {
  resolve(frame: Frame): void;
  reject(reason: Error): void;
}

/** The default worker: `flightWorker.ts` as a module. */
export const makeFlightWorker = (): FlightWorker =>
  new Worker(new URL("./flightWorker.ts", import.meta.url), { type: "module" });

export function createFlightClient(
  makeWorker: () => FlightWorker = makeFlightWorker,
): FlightClient {
  const waiting = new Map<number, Waiting>();
  let worker: FlightWorker | null = null;
  let stopped = false;

  const rejectAll = (reason: Error) => {
    for (const pending of waiting.values()) pending.reject(reason);
    waiting.clear();
  };

  // A terminated worker sends no more events, so these handlers need no
  // check that they belong to the current worker.
  const startWorker = (): FlightWorker => {
    const made = makeWorker();

    made.onmessage = ({ data }) => {
      const pending = waiting.get(data.id);

      if (pending === undefined) return;
      waiting.delete(data.id);
      if ("error" in data) pending.reject(new Error(data.error));
      else pending.resolve(data);
    };
    made.onerror = () => {
      made.terminate();
      worker = null;
      rejectAll(new Error("the flight worker failed"));
    };

    return made;
  };

  return {
    render: (request) =>
      new Promise<Frame>((resolve, reject) => {
        if (stopped) return reject(new Error("the flight client was stopped"));
        if (waiting.has(request.id)) {
          return reject(new Error(`request ${request.id} is already waiting`));
        }

        waiting.set(request.id, { resolve, reject });

        try {
          worker ??= startWorker();
          worker.postMessage(request);
        } catch (error) {
          waiting.delete(request.id);
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      }),
    stop() {
      stopped = true;
      worker?.terminate();
      worker = null;
      rejectAll(new Error("the flight client was stopped"));
    },
  };
}
