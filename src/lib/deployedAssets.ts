/**
 * The `/_next/` scripts and stylesheets the home page loads, and whether a
 * deployment serves them: a page whose assets answer 404 renders nothing.
 */
type Asset = { path: string; script: boolean };
function assets(html: string): Asset[] {
  const found: Asset[] = [];
  const seen = new Set<string>();
  for (const tag of html.match(/<(?:script|link)\b[^>]*>/gi) ?? []) {
    const attrs = new Map<string, string>();
    for (const m of tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi))
      attrs.set(m[1].toLowerCase(), (m[2] ?? m[3]).replace(/&amp;/g, "&"));
    const script = /^<script/i.test(tag);
    const key = script ? "src" : attrs.get("rel") === "stylesheet" ? "href" : "";
    const path = attrs.get(key);
    if (!path?.startsWith("/_next/") || seen.has(path)) continue;
    seen.add(path);
    found.push({ path, script });
  }
  return found;
}
/** Every `/_next/` script and stylesheet path the page loads, once, in page order. */
export function assetPaths(html: string): string[] {
  return assets(html).map((asset) => asset.path);
}
/** One line per asset the deployment does not serve correctly; empty when all are. */
export async function assetProblems(
  html: string,
  get: (path: string) => Promise<Response>,
): Promise<string[]> {
  const found = assets(html);
  if (!found.some((a) => a.script)) return ["the page references no /_next/ script"];
  const problems: string[] = [];
  for (const { path } of found) {
    const response = await get(path);
    const type = response.headers.get("content-type") ?? "";
    await response.body?.cancel();
    if (response.status < 200 || response.status >= 300) {
      problems.push(`GET ${path} answered ${response.status}`);
      continue;
    }
    const kind = path.split(/[?#]/)[0].toLowerCase();
    const lowered = type.toLowerCase();
    const wrong =
      (kind.endsWith(".js") && !lowered.includes("javascript")) ||
      (kind.endsWith(".css") && !lowered.includes("text/css"));
    if (wrong) problems.push(`GET ${path} served ${type}`);
  }
  return problems;
}
