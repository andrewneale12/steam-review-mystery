import type { Review } from "./game-types";

export const REVIEWS_PER_GAME = 6;
const MAX_TEXT = 620;
const MIN_TEXT = 40;
export const REDACTION = "█████";

/** The shape of one review in Steam's reviews response (only the fields we read). */
export type SteamReview = {
  recommendationid?: string;
  review?: string;
  voted_up?: boolean;
  votes_up?: number;
  votes_funny?: number;
  timestamp_created?: number;
  written_during_early_access?: boolean;
  received_for_free?: boolean;
  author?: { playtime_forever?: number; playtime_at_review?: number };
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The ways a review might name the game: full title, title before a subtitle, without a sequel number. */
export function titleVariants(name: string): string[] {
  const clean = name.replace(/[®™©]/g, "").trim();
  const variants = new Set<string>([clean]);
  const beforeSubtitle = clean.split(/\s*(?::|\s-\s|\s–\s)\s*/)[0]?.trim() ?? "";
  if (beforeSubtitle) variants.add(beforeSubtitle);
  for (const v of [...variants]) {
    variants.add(v.replace(/^the\s+/i, ""));
    variants.add(v.replace(/\s+(?:\d+|[ivx]+)$/i, ""));
  }
  return [...variants]
    .map((v) => v.trim())
    .filter((v) => v.replace(/[^a-z0-9]/gi, "").length >= 3)
    .sort((a, b) => b.length - a.length);
}

/** Hides the game's title wherever a review mentions it. Returns the text and how often it was hidden. */
export function redactTitle(text: string, name: string): { text: string; count: number } {
  let count = 0;
  let out = text;
  for (const variant of titleVariants(name)) {
    const pattern = escapeRegExp(variant).replace(/\s+/g, "[\\s\\-_:]*").replace(/['’]/g, "['’]?");
    const re = new RegExp(`(?<![A-Za-z0-9])${pattern}(?![A-Za-z0-9])`, "gi");
    out = out.replace(re, () => {
      count++;
      return REDACTION;
    });
  }
  return { text: out, count };
}

export function cleanReviewText(raw: string): string {
  let text = raw
    .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, "$1")
    .replace(/\[spoiler\][\s\S]*?\[\/spoiler\]/gi, "")
    .replace(/\[\/?[a-z0-9*]+(?:=[^\]]*)?\]/gi, " ")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length > MAX_TEXT) {
    const cut = text.slice(0, MAX_TEXT);
    const lastSpace = cut.lastIndexOf(" ");
    text = `${cut.slice(0, lastSpace > MAX_TEXT - 80 ? lastSpace : MAX_TEXT).trimEnd()}…`;
  }
  return text;
}

function isReadable(text: string): boolean {
  if (text.length < MIN_TEXT) return false;
  if (/[☐☑✅❌🔲]|---\{|={4,}/u.test(text)) return false; // checklist templates
  const letters = text.replace(/[^A-Za-z]/g, "").length;
  if (letters / text.length < 0.6) return false; // ASCII art, emoji walls
  return text.split(/\s+/).length >= 8;
}

/**
 * Picks the day's reviews from Steam's response: the most helpful readable ones, at least one
 * negative when there is one, ordered from the vaguest clue to the most revealing.
 */
export function selectReviews(raw: readonly SteamReview[], gameName: string): Review[] {
  const seen = new Set<string>();
  const candidates: { review: Review; revealing: number }[] = [];
  for (const r of raw) {
    if (!r.recommendationid || typeof r.review !== "string" || seen.has(r.recommendationid)) continue;
    seen.add(r.recommendationid);
    const { text, count } = redactTitle(cleanReviewText(r.review), gameName);
    if (!isReadable(text)) continue;
    candidates.push({
      revealing: count * 400 + text.length,
      review: {
        id: r.recommendationid,
        recommended: r.voted_up === true,
        text,
        playtimeAtReviewMinutes: r.author?.playtime_at_review ?? 0,
        playtimeTotalMinutes: r.author?.playtime_forever ?? 0,
        helpful: r.votes_up ?? 0,
        funny: r.votes_funny ?? 0,
        postedAt: r.timestamp_created ?? 0,
        earlyAccess: r.written_during_early_access === true,
        receivedForFree: r.received_for_free === true,
      },
    });
  }
  candidates.sort((a, b) => b.review.helpful - a.review.helpful);
  const picked = candidates.slice(0, REVIEWS_PER_GAME);
  const topNegative = candidates.find((c) => !c.review.recommended);
  if (topNegative && picked.length === REVIEWS_PER_GAME && !picked.includes(topNegative)) {
    picked[picked.length - 1] = topNegative;
  }
  return picked.sort((a, b) => a.revealing - b.revealing).map((c) => c.review);
}
