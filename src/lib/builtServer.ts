// Starts a built server on a free local port and checks the page it serves.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";

const HEADING = /<h1[^>]*>\s*Fractal Explorer\s*<\/h1>/;
const POLL_MS = 25;
const STOP_GRACE_MS = 5_000;
const REQUEST_TIMEOUT_MS = 15_000;
export interface BuiltServer {
  baseUrl: string;
  /** Everything printed so far. */
  output(): string;
  stop(): Promise<void>;
}
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close((error) => {
        if (error || address === null || typeof address === "string")
          return reject(error ?? new Error(`the port probe bound no port: ${String(address)}`));
        resolve(address.port);
      });
    });
  });
}
/** Start `serverPath` and wait for its first answer within one total deadline. */
export async function startBuiltServer(serverPath: string, deadlineMs: number): Promise<BuiltServer> {
  if (!existsSync(serverPath)) throw new Error(`the built server is missing at ${serverPath}`);
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + deadlineMs;
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT: String(port), HOSTNAME: "127.0.0.1", NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
  let exited = false;
  let resolveExit = () => {};
  const exit = new Promise<void>((resolve) => (resolveExit = resolve));
  const settle = () => { exited = true; resolveExit(); };
  child.once("error", (error) => { output += `${error.message}\n`; settle(); });
  child.once("close", settle);
  const stop = async (): Promise<void> => {
    if (exited) return;
    child.kill("SIGTERM");
    const hardKill = setTimeout(() => child.kill("SIGKILL"), STOP_GRACE_MS);
    await exit;
    clearTimeout(hardKill);
  };
  const fail = async (reason: string): Promise<never> => {
    await stop();
    throw new Error(reason);
  };
  const withOutput = (why: string) => `${why}; output:\n${output}`;
  for (;;) {
    if (exited) return fail(withOutput("the built server exited before answering"));
    const remaining = deadline - Date.now();
    if (remaining <= 0)
      return fail(withOutput(`the built server did not answer ${baseUrl}/ within ${deadlineMs}ms`));
    try {
      const response = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(remaining) });
      await response.body?.cancel();
      return { baseUrl, output: () => output, stop };
    } catch {
      if (exited) return fail(withOutput("the built server exited before answering"));
      if (Date.now() >= deadline)
        return fail(withOutput(`the built server did not answer ${baseUrl}/ within ${deadlineMs}ms`));
      await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_MS, deadline - Date.now())));
    }
  }
}
/** GET `path`; fail unless it answers 200 and holds the Fractal Explorer heading. */
export async function checkExplorerPage(server: BuiltServer, path: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${server.baseUrl}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`GET ${path} failed: ${reason}; output:\n${server.output()}`);
  }
  const body = await response.text();
  if (response.status !== 200 || !HEADING.test(body)) {
    const why =
      response.status !== 200
        ? `answered ${response.status}, expected 200`
        : "answered 200 without the Fractal Explorer heading";
    throw new Error(`GET ${path} ${why}; output:\n${server.output()}`);
  }
}
