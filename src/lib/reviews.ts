import { EVERYDAY_WORDS } from "./common-words";
import { EDITION_WORDS } from "./daily";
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

const EDITION = new RegExp(EDITION_WORDS.source, "i");
const ROMAN: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" };
const ARABIC_TO_ROMAN = new Map(Object.entries(ROMAN).map(([roman, digits]) => [digits, roman]));
/** Words that say nothing about which game it is, so they are never hidden on their own. */
const PLAIN_WORDS = new Set(
  (
    "the and for from with not you your our are was has had have can will but its his her they them this that these " +
    "those than then into out over all any new one who what when why how game games edition version online"
  ).split(" "),
);
const MINOR_WORDS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "the", "to"]);
/** Short forms players use all the time that could collide with a title's initials. */
const COMMON_ABBREVIATIONS = new Set(
  (
    "ai aaa aoe cpu dlc dps ea eu fov fps gg gpu hd hdd hdr hp hud imo lol mmo mp npc ok omg os pc ps pve pvp ram rng " +
    "rpg rts sp ssd tbh tv ui uk us usa vr wtf xp"
  ).split(" "),
);

const BEFORE = "(?<![A-Za-z0-9])";
const AFTER = "(?![A-Za-z0-9])";
const NUMERAL = "(?:\\d{1,4}|II|III|IV|VI|VII|VIII|IX|ii|iii|iv|vi|vii|viii|ix)";
/** A sequel number or year right after a name ("DOOM 2016"), but not a count ("Portal 2 hours in"). */
const SEQUEL = `(?:[\\s-]?${NUMERAL}${AFTER}(?!\\s*(?:hours?|hrs?|h\\b|minutes?|mins?|times?|years?|days?|players?|%|\\/)))?`;
const SUFFIX = `(?:['’]?s|es)?(?:[\\s-]?likes?)?${SEQUEL}`;
const GAP = "[\\s\\-_:–—.,'’]{0,3}";

type Token = { text: string; number: string | null };

function cleanName(name: string): string {
  return name
    .replace(/[®™©]/g, "")
    .replace(/’/g, "'")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripEdition(title: string): string {
  let out = title.trim();
  for (let previous = ""; previous !== out; ) {
    previous = out;
    out = out.replace(EDITION, "").trim();
  }
  return out;
}

/** A title cut at its subtitle marks: "The Witcher 3: Wild Hunt" -> ["The Witcher 3", "Wild Hunt"]. */
function titleParts(name: string): string[] {
  return stripEdition(cleanName(name))
    .split(/\s*:\s*|\s+[-–—]\s+/)
    .map(stripEdition)
    .filter(Boolean);
}

function tokenize(part: string): Token[] {
  const words = part.split(/[^A-Za-z0-9']+/).filter((w) => /[A-Za-z0-9]/.test(w));
  return words.map((text, i) => {
    if (/^\d+$/.test(text)) return { text, number: text };
    const roman = ROMAN[text.toLowerCase()];
    // "V" or "X" only counts as a number after the first word, written in capitals ("Civilization V").
    if (roman && i > 0 && text === text.toUpperCase()) return { text, number: roman };
    return { text, number: null };
  });
}

function isEveryday(word: string): boolean {
  const w = word.toLowerCase();
  const stems = [w, w.replace(/s$/, ""), w.replace(/es$/, ""), w.replace(/d$/, ""), w.replace(/ed$/, ""), w.replace(/ing$/, "")];
  return stems.some((stem) => stem.length >= 3 && EVERYDAY_WORDS.has(stem));
}

function numberPattern(digits: string): string {
  const roman = ARABIC_TO_ROMAN.get(digits);
  return roman ? `(?:${digits}|${roman}|${roman.toUpperCase()})` : digits;
}

function wordPattern(text: string): string {
  return escapeRegExp(text.replace(/'s$/i, "")).replace(/'/g, "['’]?");
}

type Rule = { re: RegExp; shoutGuard?: boolean };

/** Whole names of two words or more: the full title, the part before or after a subtitle, without "the" or a number. */
function phraseRules(parts: readonly string[]): Rule[] {
  const sequences: Token[][] = [parts.flatMap(tokenize), ...parts.map(tokenize)];
  const sources = new Set<string>();
  for (const sequence of sequences) {
    let tokens = sequence;
    if (tokens[0]?.text.toLowerCase() === "the") tokens = tokens.slice(1);
    for (const candidate of [tokens, tokens.filter((t, i) => !(t.number !== null && i === tokens.length - 1))]) {
      const words = candidate.filter((t) => t.number === null);
      if (candidate.length < 2 || words.length === 0) continue;
      if (candidate.map((t) => t.text).join("").length < 4) continue;
      sources.add(candidate.map((t) => (t.number !== null ? numberPattern(t.number) : wordPattern(t.text))).join(GAP));
    }
  }
  return [...sources]
    .sort((a, b) => b.length - a.length)
    .map((source) => ({ re: new RegExp(`${BEFORE}${source}${SUFFIX}${AFTER}`, "gi") }));
}

/** Initials players write instead of the name: "BG3", "GTA V", "CS:GO", "SoT", "L4D2". */
function acronymRules(parts: readonly string[]): Rule[] {
  const rules = new Map<string, Rule>();
  const first = parts[0] ?? "";
  for (const sequence of [tokenize(first), parts.flatMap(tokenize)]) {
    for (const dropMinor of [false, true]) {
      const kept = sequence.filter((t) => !(dropMinor && t.number === null && MINOR_WORDS.has(t.text.toLowerCase())));
      const trailing = kept.filter((t, i) => !(t.number !== null && i === kept.length - 1));
      for (const tokens of [kept, trailing]) {
        const letters = tokens.filter((t) => t.number === null).map((t) => (t.text[0] ?? "").toLowerCase());
        if (letters.length < 2 || letters.some((l) => !/[a-z]/.test(l))) continue;
        const short = letters.join("");
        const hasNumber = tokens.some((t) => t.number !== null);
        if (!hasNumber && COMMON_ABBREVIATIONS.has(short)) continue;
        // Initials alone must be capitals when they are short or spell a word ("DS", "COD").
        const anyCase = hasNumber || (short.length >= 3 && !isEveryday(short));
        const source = tokens
          .map((t, i) => {
            if (t.number !== null) return `[\\s.:-]?${numberPattern(t.number)}`;
            const letter = (t.text[0] ?? "").toUpperCase();
            const minor = MINOR_WORDS.has(t.text.toLowerCase());
            return `${i > 0 ? "[.:-]?" : ""}${!anyCase && minor ? `[${letter}${letter.toLowerCase()}]` : letter}`;
          })
          .join("");
        const numberAfter = hasNumber ? "" : SEQUEL;
        rules.set(`${source}|${anyCase}`, {
          re: new RegExp(`${BEFORE}${source}\\.?(?:['’]?s)?${numberAfter}${AFTER}`, anyCase ? "gi" : "g"),
        });
      }
    }
  }
  return [...rules.values()];
}

/**
 * Single words from the name. A distinctive word ("Witcher", "Doom") is hidden however it is written,
 * and so is a short form of a long one before a number ("Civ 6"). An everyday word ("Dead", "World")
 * is hidden only when written as a name, with a capital, and not inside a run of shouted capitals.
 */
function wordRules(parts: readonly string[]): Rule[] {
  const rules = new Map<string, Rule>();
  for (const token of parts.flatMap(tokenize)) {
    const word = token.text.replace(/'s$/i, "");
    const key = word.toLowerCase();
    if (token.number !== null || word.includes("'") || word.length < 3) continue;
    if (!/^[A-Za-z0-9]+$/.test(word) || !/[A-Za-z]/.test(word) || PLAIN_WORDS.has(key)) continue;
    if (isEveryday(key)) {
      const capital = `${key[0]?.toUpperCase() ?? ""}${key.slice(1)}`;
      rules.set(key, {
        re: new RegExp(`${BEFORE}(?:${escapeRegExp(capital)}|${escapeRegExp(key.toUpperCase())})(?:['’]?[sS])?${SEQUEL}${AFTER}`, "g"),
        shoutGuard: true,
      });
      continue;
    }
    rules.set(key, { re: new RegExp(`${BEFORE}${escapeRegExp(word)}${SUFFIX}${AFTER}`, "gi") });
    if (/^[A-Za-z]{7,}$/.test(word)) {
      for (const length of [3, 4, 5]) {
        const short = key.slice(0, length);
        rules.set(`${short}#`, { re: new RegExp(`${BEFORE}${short}[\\s-]?${NUMERAL}${AFTER}`, "gi") });
      }
    }
  }
  return [...rules.values()];
}

const isShouted = (word: string | undefined) => word !== undefined && word === word.toUpperCase();

/**
 * Hides the game's name wherever a review gives it away: the title and its parts, the series
 * (Steam's franchise names), initials and short forms, and sequel numbers that follow them.
 * Returns the text and how often something was hidden.
 */
export function redactTitle(text: string, name: string, franchises: readonly string[] = []): { text: string; count: number } {
  const names = [name, ...franchises].map(titleParts).filter((parts) => parts.length > 0);
  const rules = [...names.flatMap(phraseRules), ...names.flatMap(acronymRules), ...names.flatMap(wordRules)];
  let count = 0;
  let out = text;
  for (const rule of rules) {
    out = out.replace(rule.re, (match: string, offset: number, whole: string) => {
      if (rule.shoutGuard && /^[A-Z]{2,}/.test(match)) {
        const before = /([A-Za-z]{2,})[^A-Za-z█]*$/.exec(whole.slice(0, offset))?.[1];
        const after = /^[^A-Za-z█]*([A-Za-z]{2,})/.exec(whole.slice(offset + match.length))?.[1];
        if (isShouted(before) || isShouted(after)) return match;
      }
      count++;
      return REDACTION;
    });
  }
  // Several hidden words in a row become one mark, so the mark doesn't show how long the name is.
  out = out.replace(new RegExp(`${REDACTION}(?:[\\s:\\-–—'’]{0,3}${REDACTION})+`, "g"), REDACTION);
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
 * negative when there is one, ordered from the vaguest clue to the most revealing. `franchises`
 * are the series names Steam lists for the game; they are hidden like the title.
 */
export function selectReviews(raw: readonly SteamReview[], gameName: string, franchises: readonly string[] = []): Review[] {
  const seen = new Set<string>();
  const candidates: { review: Review; revealing: number }[] = [];
  for (const r of raw) {
    if (!r.recommendationid || typeof r.review !== "string" || seen.has(r.recommendationid)) continue;
    seen.add(r.recommendationid);
    const { text, count } = redactTitle(cleanReviewText(r.review), gameName, franchises);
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
