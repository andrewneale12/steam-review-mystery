export const MAX_GUESSES = 6;
/** Day #1 of SteamGuess (UTC). */
export const LAUNCH_DATE = "2026-12-16";
/** A game is not reused within this many days before or after another use. */
export const REPEAT_WINDOW_DAYS = 90;
/** A daily game needs at least this many usable reviews. */
export const MIN_REVIEWS = 4;

export type Review = {
  id: string;
  recommended: boolean;
  text: string;
  playtimeAtReviewMinutes: number;
  playtimeTotalMinutes: number;
  helpful: number;
  funny: number;
  postedAt: number;
  earlyAccess: boolean;
  receivedForFree: boolean;
};

export type Guess = {
  appId: number | null;
  name: string;
  correct: boolean;
  skipped: boolean;
  /** A wrong guess from the same series as the answer (shown yellow). Absent on older guesses. */
  sameSeries?: boolean;
};

export type GameStatus = "playing" | "won" | "lost";

export type PlayerStats = {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  lastPlayedDate: string | null;
  /** Wins by number of guesses used; index 0 = solved on the first guess. */
  distribution: number[];
};

export type Answer = {
  appId: number;
  name: string;
  image: string;
  storeUrl: string;
};

export type DailyState = {
  date: string;
  dayNumber: number;
  maxGuesses: number;
  status: GameStatus;
  guesses: Guess[];
  /** Only the reviews unlocked so far; all of them once the game is over. */
  reviews: Review[];
  totalReviews: number;
  /** Null until the player has finished today's game. */
  answer: Answer | null;
  stats: PlayerStats;
};

export type EndlessStats = { played: number; won: number; currentStreak: number; maxStreak: number };

export type EndlessState = {
  roundId: string;
  /** 1 for the player's first endless game, and so on. */
  roundNumber: number;
  maxGuesses: number;
  status: GameStatus;
  guesses: Guess[];
  reviews: Review[];
  totalReviews: number;
  /** Null until the player has finished this round. */
  answer: Answer | null;
  /** On a round opened from a share link: how the person who shared it did. */
  challenger: { won: boolean; guesses: number } | null;
  stats: EndlessStats;
};

export type GameError = "steam_rate_limited" | "steam_unavailable" | "day_changed" | "round_changed" | "challenge_not_found" | "challenge_unavailable" | "no_games";

export type StateResult = { ok: true; state: DailyState } | { ok: false; error: GameError };

export type EndlessResult = { ok: true; state: EndlessState } | { ok: false; error: GameError };

export type SearchResult = { appId: number; name: string; image: string | null };

export type SearchResponse = {
  results: SearchResult[];
  error: "steam_rate_limited" | "steam_unavailable" | null;
};

export function headerImage(appId: number): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`;
}

export function storeUrl(appId: number): string {
  return `https://store.steampowered.com/app/${appId}/`;
}
