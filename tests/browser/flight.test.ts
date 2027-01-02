/** A real-browser flight check, run by `make flight-check FLIGHT_URL=<url>`. */
import { chromium } from "playwright-core";
import { expect, it } from "vitest";
import { flightProblems, type FlightObservations } from "@/lib/flightCheck";
import { alreadyPassed, recordPass } from "@/lib/flightCheckRecord";
import { requestUrl, resolveIntegrationTarget } from "@/lib/integrationTarget";
import { viewLinkUpdatesFrom } from "@/lib/viewLinkState";

const PAGE_CANVAS = 'canvas[role="img"]';
const FLIGHT_CANVAS = `${PAGE_CANVAS} + canvas[aria-hidden="true"]`;
const SAMPLES = 9;
const SAMPLE_MS = 250;

declare global {
  interface Window { readCanvas: (selector: string) => { opacity: string; frame: string } }
}

/** Installed in the page before its scripts run, so every read hashes the same way. */
function installReadCanvas(): void {
  window.readCanvas = (selector) => {
    const canvas = document.querySelector<HTMLCanvasElement>(selector);
    if (canvas === null) throw new Error(`no canvas matching ${selector}`);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error(`${selector} has no 2d context`);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (const byte of data) hash = Math.imul(hash ^ byte, 16777619);
    return { opacity: getComputedStyle(canvas).opacity, frame: `${canvas.width}x${canvas.height}:${(hash >>> 0).toString(16)}` };
  };
}

const target = resolveIntegrationTarget({ INTEGRATION_URL: process.env.INTEGRATION_URL || process.env.FLIGHT_URL });
const zoomOf = (fragment: string) => String(viewLinkUpdatesFrom(fragment).zoomLevel);

it("flies, pauses and reports what flightProblems says", async () => {
  const version = (await (await fetch(requestUrl(target.baseUrl, "/api/version"))).json()) as { commit?: string | null };
  const commit = typeof version.commit === "string" ? version.commit : null;
  console.log(`flight-check: staging serves ${commit ?? "unknown"}`);

  const api = process.env.FLIGHT_STATUS_API, token = process.env.FLIGHT_STATUS_TOKEN;
  const statusCommit = commit !== null && commit !== "unknown" && api && token ? { api, token, commit } : null;
  if (statusCommit && await alreadyPassed(statusCommit.api, statusCommit.token, statusCommit.commit)) {
    console.log(`flight-check: ${statusCommit.commit} already passed`);
    return;
  }

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage();
    let workersStarted = 0;
    const errors: string[] = [];
    page.on("worker", () => { workersStarted++; });
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(installReadCanvas);

    await page.goto(target.baseUrl, { waitUntil: "load" });
    // The opening link is written once the first full render settles.
    await page.waitForFunction(() => window.location.hash.length > 1, undefined, { timeout: 30_000 });
    const hashBefore = await page.evaluate(() => window.location.hash);
    const zoomBefore = zoomOf(hashBefore);
    const pageBefore = (await page.evaluate((s) => window.readCanvas(s), PAGE_CANVAS)).frame;

    await page.getByRole("button", { name: "Auto-wander", exact: true }).click();
    // If the flight never shows, the samples record opacity "0" and flightProblems names it.
    await page.waitForFunction((s) => {
      const canvas = document.querySelector(s);
      return canvas !== null && getComputedStyle(canvas).opacity === "1";
    }, FLIGHT_CANVAS, { timeout: 30_000 }).catch(() => null);

    // Opacity turns on at the click, before any frame is drawn: sampling waits for a change.
    const firstFrame = await page.evaluate((s) => {
      const canvas = document.querySelector(s);
      return canvas === null ? null : window.readCanvas(s).frame;
    }, FLIGHT_CANVAS);
    if (firstFrame !== null) {
      await page.waitForFunction(
        ([s, before]) => window.readCanvas(s).frame !== before,
        [FLIGHT_CANVAS, firstFrame],
        { timeout: 15_000 },
      ).catch(() => null);
    }

    const opacities: string[] = [];
    const frames: string[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const sample = await page.evaluate((s) => window.readCanvas(s), FLIGHT_CANVAS);
      opacities.push(sample.opacity);
      frames.push(sample.frame);
      await page.waitForTimeout(SAMPLE_MS);
    }

    // The first move takes 2 s at Medium speed, so the pause comes at least 2.5 s after the first drawn frame.
    await page.waitForTimeout(1000);
    await page.keyboard.press("Shift");
    // The next frame has the paused picture on the page canvas.
    const after = await page.evaluate((s) => new Promise<{ page: string }>((resolve) => {
      requestAnimationFrame(() => resolve({ page: window.readCanvas(s).frame }));
    }), PAGE_CANVAS);
    // The address bar does not move during a flight, so the first change is the paused view,
    // written once it has drawn in full.
    await page.waitForFunction(
      (before) => window.location.hash !== before,
      hashBefore,
      { timeout: 15_000 },
    ).catch(() => null);
    const zoomAfterPause = zoomOf(await page.evaluate(() => window.location.hash));

    const seen: FlightObservations = {
      workersStarted, opacities, frames, errors, pageBefore,
      pageAfterPause: after.page, zoomBefore, zoomAfterPause,
    };
    const problems = flightProblems(seen);
    expect(problems).toEqual([]);
    if (problems.length === 0 && statusCommit) await recordPass(statusCommit.api, statusCommit.token, statusCommit.commit);
  } finally {
    await browser.close();
  }
});
