/**
 * Which picture a shared view previews as.
 *
 * Previews are built ahead of time rather than drawn on demand by `/api/og`, an
 * unauthenticated route that used to render a PNG per request: any stranger
 * could ask for that work. `scripts/make-og-previews.mjs` draws one 1200x630
 * picture per catalogue place into `public/og/<place-id>.jpg`, and
 * {@link ogImageFor} names the nearest place of the view's fractal
 * ({@link nearestPlace}), or the application's static card when there is no
 * place. The mapping is pure and deterministic — a shared link's card is stable
 * and a fetcher caches one image per place — and is the only rule behind both
 * the head's path and the generator's files, so the two cannot disagree.
 */

import { PLACES, nearestPlace, type PlaceView } from "./places";

/** The directory the pre-built previews are served from, under `public/`. */
export const OG_IMAGE_DIR = "/og";

/** The shape every preview picture is drawn at: the Open Graph card's. */
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/**
 * Most one pre-built picture may weigh. The generator draws each at
 * `MAX_QUALITY` and steps the quality down only as far as it must to fit — a
 * budget every picture meets, not a guard it hopes to stay under —
 * and `src/__tests__/og-previews.test.ts` holds the committed pictures to it.
 */
export const OG_IMAGE_MAX_BYTES = 200 * 1024;

/**
 * The application's own card, `public/og-card-2.png`, for a page with no view
 * (`scripts/make-og-card.mjs`). The `2` busts a chat app's cached old card; a
 * new card means a new name and file.
 */
export const CARD_PATH = "/og-card-2.png";

/** The card's size, the shape every preview picture is drawn at. */
export const CARD_WIDTH = OG_IMAGE_WIDTH;
export const CARD_HEIGHT = OG_IMAGE_HEIGHT;

/**
 * The path a place's pre-built picture is served from. The one place the file
 * name is spelled out: the generator writes `public${ogImagePath(id)}` and the
 * metadata names it, so place and picture cannot differ.
 */
export function ogImagePath(placeId: string): string {
  return `${OG_IMAGE_DIR}/${placeId}.jpg`;
}

/**
 * The picture a view previews as.
 *
 * @param view - The view a link names, as the page holds it
 * @returns The nearest place's pre-built picture, or {@link CARD_PATH} when
 *   the view has no place — unmeasurable, or a fractal the catalogue has none
 *   of (which its own test rules out for every fractal this build knows)
 */
export function ogImageFor(view: PlaceView): string {
  const place = nearestPlace(view, PLACES);

  return place === null ? CARD_PATH : ogImagePath(place.id);
}
