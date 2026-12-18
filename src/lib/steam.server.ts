import type { Review, SearchResult } from "./game-types";
import { usableFranchises } from "./daily";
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

async function steamJson(url: string, timeoutMs = 9000): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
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

/** The reviews to show for a game, with its title and series hidden; fewer than six when Steam has few. */
export async function fetchGameReviews(appId: number, name: string): Promise<Review[]> {
  const [helpful, franchiseNames] = await Promise.all([getAppReviews(appId, "all"), fetchFranchises([appId])]);
  // The series name gives the game away as well as the title; without Steam's answer only the title is hidden.
  const franchises = franchiseNames.get(appId) ?? [];
  let reviews = selectReviews(helpful, name, franchises);
  if (reviews.length < REVIEWS_PER_GAME) {
    const recent = await getAppReviews(appId, "recent");
    reviews = selectReviews([...helpful, ...recent], name, franchises);
  }
  return reviews;
}

const STORE_API = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const FRANCHISE_TTL_MS = 24 * 60 * 60_000;
const FRANCHISE_CACHE_MAX = 2000;
const franchiseCache = new Map<number, { at: number; names: string[] }>();

type StoreItemsBody = {
  response?: {
    store_items?: {
      appid?: number;
      success?: number;
      basic_info?: {
        franchises?: { name?: string }[];
        publishers?: { name?: string }[];
        developers?: { name?: string }[];
      };
    }[];
  };
};

const names = (list: { name?: string }[] | undefined): string[] =>
  (list ?? []).flatMap((entry) => (typeof entry.name === "string" && entry.name ? [entry.name] : []));

/**
 * The series ("franchise") names Steam's store lists for each game, in one request. Games Steam
 * gives no franchise get an empty list. A game is missing from the result when Steam could not be
 * asked, so the caller falls back to comparing titles; this never throws.
 */
export async function fetchFranchises(appIds: readonly number[]): Promise<Map<number, string[]>> {
  const found = new Map<number, string[]>();
  const missing: number[] = [];
  for (const id of new Set(appIds)) {
    const hit = franchiseCache.get(id);
    if (hit && Date.now() - hit.at < FRANCHISE_TTL_MS) found.set(id, hit.names);
    else missing.push(id);
  }
  if (missing.length === 0) return found;

  const input = {
    ids: missing.map((appid) => ({ appid })),
    context: { language: "english", country_code: "US" },
    data_request: { include_basic_info: true },
  };
  try {
    const params = new URLSearchParams({ input_json: JSON.stringify(input) });
    const body = (await steamJson(`${STORE_API}?${params}`, 4000)) as StoreItemsBody;
    for (const item of body.response?.store_items ?? []) {
      if (typeof item.appid !== "number" || item.success !== 1) continue;
      const info = item.basic_info;
      const kept = usableFranchises(names(info?.franchises), [...names(info?.publishers), ...names(info?.developers)]);
      if (franchiseCache.size >= FRANCHISE_CACHE_MAX) {
        const oldest = franchiseCache.keys().next().value;
        if (oldest !== undefined) franchiseCache.delete(oldest);
      }
      franchiseCache.set(item.appid, { at: Date.now(), names: kept });
      found.set(item.appid, kept);
    }
  } catch (error) {
    if (!(error instanceof SteamError)) throw error;
    console.error("Steam franchise lookup failed; judging the series from titles", error.kind);
  }
  return found;
}
