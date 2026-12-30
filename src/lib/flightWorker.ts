/**
 * The flight worker: answers each {@link FrameRequest} with its key frame. Only
 * wiring. The pixel buffer is handed over, not copied; a failed request is
 * answered with its error, so the client rejects it instead of waiting.
 */
import type { FlightAnswer } from "./flightClient";
import { type FrameRequest, renderFrame } from "./flightFrame";

// The DOM lib has no worker scope; this names the part of it used here.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<FrameRequest>) => void) | null;
  postMessage(message: FlightAnswer, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data: request }) => {
  try {
    const frame = renderFrame(request);

    scope.postMessage(frame, [frame.pixels.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ id: request.id, error: String(error) });
  }
};
