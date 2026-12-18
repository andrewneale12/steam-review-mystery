import {
  LAUNCH_DATE,
  MAX_GUESSES,
  type EndlessStats,
  type GameStatus,
  type Guess,
  type PlayerStats,
} from "./game-types";

const DAY_MS = 86_400_000;

/** The shared game day: the calendar date in UTC, as YYYY-MM-DD. */
export function utcDateString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Puzzle number: launch day is #1. */
export function dayNumber(date: string): number {
  return daysBetween(LAUNCH_DATE, date) + 1;
}

export function msUntilNextUtcDay(now: Date = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return next - now.getTime();
}

/** FNV-1a, 32-bit: stable across servers, so every player gets the same pick. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic daily pick: the same date, pool and exclusions always give the same game.
 * Games in `excluded` (recently used or already scheduled) are skipped while others remain.
 */
export function pickDailyGame<T extends { app_id: number }>(
  date: string,
  pool: readonly T[],
  excluded: ReadonlySet<number>,
): T | null {
  const sorted = [...pool].sort((a, b) => a.app_id - b.app_id);
  const fresh = sorted.filter((g) => !excluded.has(g.app_id));
  const candidates = fresh.length > 0 ? fresh : sorted;
  if (candidates.length === 0) return null;
  return candidates[hashString(`steamguess:${date}`) % candidates.length] ?? null;
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

export function isCorrectGuess(
  guess: { appId: number | null; name: string },
  answer: { appId: number; name: string },
): boolean {
  if (guess.appId !== null && guess.appId === answer.appId) return true;
  const a = normalizeName(guess.name);
  return a.length > 0 && a === normalizeName(answer.name);
}

/** Edition wording at the end of a (lowercased) title, which is not part of the game's name. */
export const EDITION_WORDS =
  /\s+(?:(?:special|definitive|enhanced|complete|legendary|anniversary|legacy|ultimate|deluxe|gold|game of the year|goty|pc)\s+edition|goty|remastered|remake|ultra deluxe|director'?s cut|hd|classic|legacy)$/;

/** The series part of a title: no subtitle, edition wording or sequel number ("Portal 2" -> "portal"). */
export function seriesKey(name: string): string {
  let key = name
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/’/g, "'")
    .split(/:|\s[-–—]\s/)[0]!
    .trim();
  for (let previous = ""; previous !== key; ) {
    previous = key;
    key = key.replace(EDITION_WORDS, "").replace(/\s+(?:\d+|[ivx]{1,4})$/, "").trim();
  }
  return key
    .replace(/^the\s+/, "")
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Whether two different games belong to the same series, judged from their titles alone: the same
 * series part ("Fallout 4" and "Fallout: New Vegas"), or one title beginning with the other's
 * series part when that part is at least two words ("Resident Evil 4" and "Resident Evil Village").
 */
export function isSameSeries(guessName: string, answerName: string): boolean {
  const guess = seriesKey(guessName);
  const answer = seriesKey(answerName);
  if (guess.length < 3 || answer.length < 3) return false;
  if (guess === answer) return true;
  const begins = (title: string, key: string) => key.includes(" ") && title.startsWith(`${key} `);
  return begins(guess, answer) || begins(answer, guess);
}

/** A series name as Steam writes it ("THE WITCHER®"), reduced for comparison ("witcher"). */
export function franchiseKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the\s+/, "");
}

/**
 * The franchise names Steam lists for a game that really name a series. A name that is just the
 * game's publisher or developer is dropped: it would tie together everything that company made.
 */
export function usableFranchises(franchises: readonly string[], companies: readonly string[]): string[] {
  const companyKeys = new Set(companies.map(franchiseKey));
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const name of franchises) {
    const key = franchiseKey(name);
    if (key.length < 2 || companyKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    kept.push(name);
  }
  return kept;
}

export type SeriesGame = { name: string; franchises?: readonly string[] };

/**
 * Whether two different games belong to the same series. Steam's franchise for each game decides
 * when both have one in common ("DOOM" and "DOOM Eternal"). Steam leaves the franchise empty on
 * many games, so a title is also compared with the other game's franchise ("Portal" against the
 * "Portal" franchise of "Portal 2"), and finally the two titles with each other.
 */
export function inSameSeries(guess: SeriesGame, answer: SeriesGame): boolean {
  const guessFranchises = guess.franchises ?? [];
  const answerFranchises = answer.franchises ?? [];
  const answerKeys = new Set(answerFranchises.map(franchiseKey));
  if (guessFranchises.some((f) => answerKeys.has(franchiseKey(f)))) return true;
  if (answerFranchises.some((f) => isSameSeries(guess.name, f))) return true;
  if (guessFranchises.some((f) => isSameSeries(answer.name, f))) return true;
  return isSameSeries(guess.name, answer.name);
}

/**
 * A player's guess as it is stored: right, wrong, or wrong but in the answer's series.
 * `franchises` are Steam's series names for each game, when the server could get them.
 */
export function judgeGuess(
  guess: { appId: number | null; name: string },
  answer: { appId: number; name: string },
  franchises: { guess?: readonly string[]; answer?: readonly string[] } = {},
): Guess {
  const correct = isCorrectGuess(guess, answer);
  return {
    appId: guess.appId,
    name: guess.name,
    correct,
    skipped: false,
    sameSeries:
      !correct &&
      inSameSeries(
        { name: guess.name, franchises: franchises.guess ?? [] },
        { name: answer.name, franchises: franchises.answer ?? [] },
      ),
  };
}

export function statusAfterGuess(guesses: readonly Guess[]): GameStatus {
  if (guesses.some((g) => g.correct)) return "won";
  return guesses.length >= MAX_GUESSES ? "lost" : "playing";
}

/** How many reviews a player may see: one to start, one more per wrong guess. */
export function revealedReviewCount(
  guessCount: number,
  status: GameStatus,
  totalReviews: number,
): number {
  if (status !== "playing") return totalReviews;
  return Math.min(totalReviews, guessCount + 1);
}

export const EMPTY_STATS: PlayerStats = {
  played: 0,
  won: 0,
  currentStreak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
  distribution: [0, 0, 0, 0, 0, 0],
};

/** Records a finished game. A streak counts consecutive UTC days won. */
export function applyResult(
  stats: PlayerStats,
  date: string,
  won: boolean,
  guessesUsed: number,
): PlayerStats {
  if (stats.lastPlayedDate === date) return stats;
  const continues = stats.lastPlayedDate !== null && addDays(stats.lastPlayedDate, 1) === date;
  const currentStreak = won ? (continues ? stats.currentStreak : 0) + 1 : 0;
  const distribution = Array.from({ length: MAX_GUESSES }, (_, i) => stats.distribution[i] ?? 0);
  if (won && guessesUsed >= 1 && guessesUsed <= MAX_GUESSES) {
    distribution[guessesUsed - 1] = (distribution[guessesUsed - 1] ?? 0) + 1;
  }
  return {
    played: stats.played + 1,
    won: stats.won + (won ? 1 : 0),
    currentStreak,
    maxStreak: Math.max(stats.maxStreak, currentStreak),
    lastPlayedDate: date,
    distribution,
  };
}

/** The streak to show today: it is lost once a whole day passes without playing. */
export function activeStreak(stats: PlayerStats, today: string): number {
  if (stats.lastPlayedDate === null) return 0;
  return daysBetween(stats.lastPlayedDate, today) <= 1 ? stats.currentStreak : 0;
}

/** Records a finished endless round. The endless streak counts wins in a row, whatever the day. */
export function applyEndlessResult(stats: EndlessStats, won: boolean): EndlessStats {
  const currentStreak = won ? stats.currentStreak + 1 : 0;
  return {
    played: stats.played + 1,
    won: stats.won + (won ? 1 : 0),
    currentStreak,
    maxStreak: Math.max(stats.maxStreak, currentStreak),
  };
}

/**
 * The games an endless round may use: never today's or an upcoming daily game (that would spoil
 * it), and not one the player saw recently while other games remain.
 */
export function endlessCandidates<T extends { app_id: number }>(
  pool: readonly T[],
  dailyIds: ReadonlySet<number>,
  recentIds: ReadonlySet<number>,
): T[] {
  const safe = pool.filter((g) => !dailyIds.has(g.app_id));
  const fresh = safe.filter((g) => !recentIds.has(g.app_id));
  return fresh.length > 0 ? fresh : safe;
}

export function winPercentage(stats: { played: number; won: number }): number {
  return stats.played === 0 ? 0 : Math.round((stats.won / stats.played) * 100);
}

export function buildShareText(input: {
  dayNumber: number;
  guesses: readonly Guess[];
  status: GameStatus;
  streak: number;
  url: string;
}): string {
  const score = input.status === "won" ? String(input.guesses.length) : "X";
  const squares = Array.from({ length: MAX_GUESSES }, (_, i) => {
    const g = input.guesses[i];
    if (!g) return "⬜";
    if (g.correct) return "🟩";
    if (g.sameSeries) return "🟨";
    return g.skipped ? "⬛" : "🟥";
  }).join("");
  const lines = [`SteamGuess #${input.dayNumber} ${score}/${MAX_GUESSES}`, squares];
  if (input.streak > 1) lines.push(`🔥 ${input.streak} day streak`);
  lines.push(input.url);
  return lines.join("\n");
}

/** Share text for an endless round: the score and a link that opens the same game, never its name. */
export function buildChallengeShareText(input: { guesses: readonly Guess[]; status: GameStatus; url: string }): string {
  const score = input.status === "won" ? String(input.guesses.length) : "X";
  const squares = Array.from({ length: MAX_GUESSES }, (_, i) => {
    const g = input.guesses[i];
    if (!g) return "⬜";
    if (g.correct) return "🟩";
    if (g.sameSeries) return "🟨";
    return g.skipped ? "⬛" : "🟥";
  }).join("");
  return [`SteamGuess Endless ${score}/${MAX_GUESSES}`, squares, "Can you guess the same game?", input.url].join("\n");
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return hours.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
