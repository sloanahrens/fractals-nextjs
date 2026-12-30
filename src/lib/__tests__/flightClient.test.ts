/**
 * `createFlightClient` over a fake worker: each request resolves with its own
 * answer, an unknown id is ignored, a worker error or `stop` rejects every
 * waiting request, and a refused request rejects rather than hangs.
 */
import { describe, expect, it } from "vitest";

import {
  type FlightAnswer,
  type FlightWorker,
  createFlightClient,
} from "../flightClient";
import type { FrameRequest } from "../flightFrame";

// The client reads a request's id and passes the rest through, so a test carries only the id.
const request = (id: number) => ({ id }) as FrameRequest;
const frame = (id: number) => ({ id }) as FlightAnswer;

class FakeWorker implements FlightWorker {
  posted: FrameRequest[] = [];
  terminated = false;
  failPosts = false;
  onmessage: ((event: MessageEvent<FlightAnswer>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;

  postMessage(message: FrameRequest): void {
    if (this.failPosts) throw new Error("could not post");
    this.posted.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(data: FlightAnswer): void {
    this.onmessage?.({ data } as MessageEvent<FlightAnswer>);
  }
  fail(): void {
    this.onerror?.({} as ErrorEvent);
  }
}

describe("createFlightClient", () => {
  it("resolves each request with the answer of its own id", async () => {
    const worker = new FakeWorker();
    const client = createFlightClient(() => worker);

    const first = client.render(request(1));
    const second = client.render(request(2));
    worker.answer(frame(2));
    worker.answer(frame(1));

    await expect(first).resolves.toEqual(frame(1));
    await expect(second).resolves.toEqual(frame(2));
  });

  it("ignores an answer whose id nothing waits for", async () => {
    const worker = new FakeWorker();
    const client = createFlightClient(() => worker);

    const pending = client.render(request(1));
    worker.answer(frame(99));
    worker.answer(frame(1));

    await expect(pending).resolves.toEqual(frame(1));
  });

  it("rejects all waiting requests on a worker error, then makes a new one", async () => {
    const workers: FakeWorker[] = [];
    const client = createFlightClient(() => {
      workers.push(new FakeWorker());
      return workers[workers.length - 1];
    });

    const first = client.render(request(1));
    const second = client.render(request(2));
    workers[0].fail();

    await expect(first).rejects.toThrow("the flight worker failed");
    await expect(second).rejects.toThrow("the flight worker failed");
    expect(workers[0].terminated).toBe(true);

    const next = client.render(request(3));
    workers[1].answer(frame(3));

    await expect(next).resolves.toEqual(frame(3));
  });

  it("rejects all waiting requests and terminates the worker on stop", async () => {
    const worker = new FakeWorker();
    const client = createFlightClient(() => worker);

    const first = client.render(request(1));
    const second = client.render(request(2));
    client.stop();

    await expect(first).rejects.toThrow("the flight client was stopped");
    await expect(second).rejects.toThrow("the flight client was stopped");
    expect(worker.terminated).toBe(true);
  });

  it("refuses a render after stop", async () => {
    const client = createFlightClient(() => new FakeWorker());
    client.stop();

    await expect(client.render(request(1))).rejects.toThrow(
      "the flight client was stopped",
    );
  });

  it("refuses a second request with an id already waiting", async () => {
    const worker = new FakeWorker();
    const client = createFlightClient(() => worker);

    const first = client.render(request(1));

    await expect(client.render(request(1))).rejects.toThrow(
      "request 1 is already waiting",
    );
    worker.answer(frame(1));

    await expect(first).resolves.toEqual(frame(1));
    expect(worker.posted).toHaveLength(1);
  });

  it("rejects with the error when the worker cannot be made", async () => {
    const client = createFlightClient(() => {
      throw new Error("no workers here");
    });

    await expect(client.render(request(1))).rejects.toThrow("no workers here");
  });

  it("rejects a request that cannot be posted, and frees its id", async () => {
    const worker = new FakeWorker();
    worker.failPosts = true;
    const client = createFlightClient(() => worker);

    await expect(client.render(request(1))).rejects.toThrow("could not post");

    worker.failPosts = false;
    const retry = client.render(request(1));
    worker.answer(frame(1));

    await expect(retry).resolves.toEqual(frame(1));
  });

  it("rejects only the request a worker answers with an error", async () => {
    const worker = new FakeWorker();
    const client = createFlightClient(() => worker);

    const failed = client.render(request(1));
    const fine = client.render(request(2));
    worker.answer({ id: 1, error: "unknown fractal" });
    worker.answer(frame(2));

    await expect(failed).rejects.toThrow("unknown fractal");
    await expect(fine).resolves.toEqual(frame(2));
  });
});
