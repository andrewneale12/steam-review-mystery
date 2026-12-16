import type { Review, SearchResult } from "./game-types";
import { REVIEWS_PER_GAME, selectReviews, type SteamReview } from "./reviews";

export class SteamError extends Error {
  constructor(public kind: "rate_limited" | "unavailable") {
    super(`Steam ${kind}`);
  }
}

const STORE = "https://store.steampowered.com";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; SteamGuess/1.0)",
  Accept: "application/json",
};

async function steamJson(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(9000) });
  } catch (error) {
    console.error("Steam request failed", url, error);
    throw new SteamError("unavailable");
  }
  if (res.status === 429) throw new SteamError("rate_limited");
  if (!res.ok) {
    console.error("Steam responded", res.status, url);
    throw new SteamError("unavailable");
  }
  try {
    return await res.json();
  } catch {
    throw new SteamError("unavailable");
  }
}

// Small per-instance cache: repeated keystrokes for the same term don't hit Steam again.
const SEARCH_TTL_MS = 10 * 60_000;
const SEARCH_CACHE_MAX = 300;
const searchCache = new Map<string, { at: number; results: SearchResult[] }>();

/** Live game search through the Steam Store search API. */
export async function searchSteam(term: string): Promise<SearchResult[]> {
  const key = term.trim().toLowerCase();
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return hit.results;

  const params = new URLSearchParams({ term: term.trim(), l: "english", cc: "US" });
  const body = (await steamJson(`${STORE}/api/storesearch/?${params}`)) as {
    items?: { type?: string; name?: string; id?: number; tiny_image?: string }[];
  };
  const results: SearchResult[] = [];
  for (const item of body.items ?? []) {
    if (item.type !== "app" || typeof item.id !== "number" || !item.name) continue;
    results.push({ appId: item.id, name: item.name, image: item.tiny_image ?? null });
  }
  if (searchCache.size >= SEARCH_CACHE_MAX) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  searchCache.set(key, { at: Date.now(), results });
  return results;
}

type ReviewsBody = { success?: number; reviews?: SteamReview[] };

/**
 * Steam's GetAppReviews. The documented path is /appreviews/<appid>; Steam also serves the
 * same response at /ajaxappreviews/<appid>, used when the first one redirects.
 */
async function getAppReviews(appId: number, filter: "all" | "recent"): Promise<SteamReview[]> {
  const params = new URLSearchParams({
    json: "1",
    filter,
    language: "english",
    num_per_page: "100",
    day_range: "365",
    review_type: "all",
    purchase_type: "all",
    filter_offtopic_activity: "1",
  });
  let lastError: SteamError = new SteamError("unavailable");
  for (const path of ["appreviews", "ajaxappreviews"]) {
    try {
      const body = (await steamJson(`${STORE}/${path}/${appId}?${params}`)) as ReviewsBody;
      if (body.success === 1 && Array.isArray(body.reviews)) return body.reviews;
    } catch (error) {
      if (!(error instanceof SteamError)) throw error;
      if (error.kind === "rate_limited") throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/** The reviews to show for a game, with the title hidden; fewer than six when Steam has few. */
export async function fetchGameReviews(appId: number, name: string): Promise<Review[]> {
  const helpful = await getAppReviews(appId, "all");
  let reviews = selectReviews(helpful, name);
  if (reviews.length < REVIEWS_PER_GAME) {
    const recent = await getAppReviews(appId, "recent");
    reviews = selectReviews([...helpful, ...recent], name);
  }
  return reviews;
}
