import { CARD_PATH } from "@/lib/ogImage";
import { siteOrigin } from "@/lib/siteOrigin";
import { previewForQuery } from "@/lib/viewPreview";

// The answer turns on the query, so there is nothing to prerender.
export const dynamic = "force-dynamic";

/**
 * GET /api/og?<view link>: a 308 to the picture that view previews as.
 *
 * It used to draw the view as a 1200x630 PNG, an unauthenticated endpoint any
 * stranger could ask to spend CPU on, so every picture is now pre-built and
 * this route only names the file (`ogImage.ts`). Crawlers and chat apps with
 * cached `/api/og?<view>` URLs still ask, and the redirect keeps those previews
 * working with no render.
 *
 * The picture is chosen by the page's own rule (`previewForQuery`), so the URL
 * matches the shared page's head. A query that is not a view — empty, garbage,
 * or a tour link this build cannot read — goes to the static card rather than
 * a 404, so an old cached URL never shows a broken image. The origin is read
 * from the request (`siteOrigin`), validated, never echoed raw.
 */
export function GET(request: Request): Response {
  const search = new URL(request.url).search;
  const image = previewForQuery(search)?.image ?? CARD_PATH;
  const origin = siteOrigin((name) => request.headers.get(name), {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  });

  return new Response(null, {
    status: 308,
    headers: {
      Location: `${origin}${image}`,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
