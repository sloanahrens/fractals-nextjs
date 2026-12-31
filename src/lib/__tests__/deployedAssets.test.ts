import { describe, expect, it } from "vitest";
import { assetPaths, assetProblems } from "@/lib/deployedAssets";

const SCRIPT = '<script src="/_next/static/chunks/main.js"></script>';
const CSS = '<link rel="stylesheet" href="/_next/static/css/app.css">';
const PAGE =
  `<html><head>${CSS}<link rel="icon" href="/favicon.png">${SCRIPT}` +
  '<script src="/_next/static/chunks/main.js"></script>' +
  '<script src="/_next/static/chunks/vendor.js?dpl=1&amp;v=2"></script>' +
  '<script src="https://cdn.example/app.js"></script></head></html>';
const reply = (status: number, type: string) =>
  new Response(null, { status, headers: { "content-type": type } });
describe("deployed assets", () => {
  it("finds the _next scripts and stylesheets once, in page order, decoded", () => {
    expect(assetPaths(PAGE)).toEqual([
      "/_next/static/css/app.css",
      "/_next/static/chunks/main.js",
      "/_next/static/chunks/vendor.js?dpl=1&v=2",
    ]);
  });
  it("reports no problems when every file is served, and cancels each body", async () => {
    let last: Response | undefined;
    const problems = await assetProblems(PAGE, async (path) => {
      const type = path.endsWith(".css") ? "text/css" : "application/javascript";
      last = new Response("body", { status: 200, headers: { "content-type": type } });
      return last;
    });
    expect(problems).toEqual([]);
    expect(last?.bodyUsed).toBe(true);
  });
  it("names a missing file", async () => {
    const problems = await assetProblems(SCRIPT, async () => reply(404, "text/html"));
    expect(problems).toEqual(["GET /_next/static/chunks/main.js answered 404"]);
  });
  it("names a file served with the wrong content type", async () => {
    const problems = await assetProblems(CSS + SCRIPT, async (path) =>
      reply(200, path.endsWith(".css") ? "text/html" : "text/css"),
    );
    expect(problems).toEqual([
      "GET /_next/static/css/app.css served text/html",
      "GET /_next/static/chunks/main.js served text/css",
    ]);
  });
  it("names a page with no _next script", async () => {
    const problems = await assetProblems(CSS, async () => reply(200, "text/css"));
    expect(problems).toEqual(["the page references no /_next/ script"]);
  });
  it("lets a rejecting get reject", async () => {
    await expect(
      assetProblems(SCRIPT, () => Promise.reject(new Error("offline"))),
    ).rejects.toThrow("offline");
  });
});
