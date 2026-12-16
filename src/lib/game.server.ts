import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import {
  EMPTY_STATS,
  addDays,
  applyResult,
  dayNumber,
  isCorrectGuess,
  judgeGuess,
  pickDailyGame,
  revealedReviewCount,
  statusAfterGuess,
  utcDateString,
} from "./daily";
import {
  MIN_REVIEWS,
  REPEAT_WINDOW_DAYS,
  headerImage,
  storeUrl,
  type DailyState,
  type GameError,
  type GameStatus,
  type Guess,
  type PlayerStats,
  type Review,
  type StateResult,
} from "./game-types";
import { SteamError, fetchFranchises, fetchGameReviews } from "./steam.server";

// The answer and other players' progress must never reach a browser, so these tables have no
// browser access at all; every read and write goes through this server-only module.

export type DailyRow = { game_date: string; app_id: number; name: string; source: string; reviews: Review[] };

export class NoGamesError extends Error {}

export function fail(context: string, error: { message: string } | null): void {
  if (error) throw new Error(`${context}: ${error.message}`);
}

async function readDaily(date: string): Promise<(Omit<DailyRow, "reviews"> & { reviews: Review[] | null }) | null> {
  const { data, error } = await supabaseAdmin
    .from("daily_games")
    .select("game_date, app_id, name, source, reviews")
    .eq("game_date", date)
    .maybeSingle();
  fail("read daily game", error);
  if (!data) return null;
  return { ...data, reviews: (data.reviews as unknown as Review[] | null) ?? null };
}

/** App ids used or scheduled within the repeat window around a date (that date itself excluded). */
export async function gamesUsedAround(date: string): Promise<Map<number, string>> {
  const { data, error } = await supabaseAdmin
    .from("daily_games")
    .select("app_id, game_date")
    .gte("game_date", addDays(date, -REPEAT_WINDOW_DAYS))
    .lte("game_date", addDays(date, REPEAT_WINDOW_DAYS))
    .neq("game_date", date);
  fail("read recent games", error);
  return new Map((data ?? []).map((r) => [r.app_id, r.game_date]));
}

/**
 * The mystery game for a date. An admin's scheduled game wins; otherwise the game is picked
 * deterministically from the pool, skipping recently used games, and stored with its reviews so
 * every player sees the same game and the same reviews all day.
 */
export async function ensureDailyGame(date: string): Promise<DailyRow> {
  const existing = await readDaily(date);
  if (existing?.reviews && existing.reviews.length > 0) return { ...existing, reviews: existing.reviews };

  if (existing) {
    const reviews = await fetchGameReviews(existing.app_id, existing.name);
    if (reviews.length < MIN_REVIEWS) throw new SteamError("unavailable");
    const { error } = await supabaseAdmin
      .from("daily_games")
      .update({ reviews: reviews as unknown as Json })
      .eq("game_date", date)
      .is("reviews", null);
    fail("save reviews", error);
  } else {
    const { data: pool, error } = await supabaseAdmin
      .from("games")
      .select("app_id, name")
      .eq("active", true)
      .order("app_id")
      .limit(1000);
    fail("read game pool", error);
    if (!pool || pool.length === 0) throw new NoGamesError("The game pool is empty");

    const excluded = new Set((await gamesUsedAround(date)).keys());
    let saved = false;
    for (let attempt = 0; attempt < 4 && !saved; attempt++) {
      const pick = pickDailyGame(date, pool, excluded);
      if (!pick) break;
      const reviews = await fetchGameReviews(pick.app_id, pick.name);
      if (reviews.length < MIN_REVIEWS) {
        excluded.add(pick.app_id);
        continue;
      }
      // Another request may have stored today's game first; theirs is kept.
      const { error: insertError } = await supabaseAdmin.from("daily_games").upsert(
        { game_date: date, app_id: pick.app_id, name: pick.name, source: "auto", reviews: reviews as unknown as Json },
        { onConflict: "game_date", ignoreDuplicates: true },
      );
      fail("save daily game", insertError);
      saved = true;
    }
    if (!saved) throw new SteamError("unavailable");
  }

  const row = await readDaily(date);
  if (!row?.reviews) throw new SteamError("unavailable");
  return { ...row, reviews: row.reviews };
}

async function readStats(playerId: string): Promise<PlayerStats> {
  const { data, error } = await supabaseAdmin
    .from("player_stats")
    .select("played, won, current_streak, max_streak, last_played_date, distribution")
    .eq("player_id", playerId)
    .maybeSingle();
  fail("read stats", error);
  if (!data) return EMPTY_STATS;
  return {
    played: data.played,
    won: data.won,
    currentStreak: data.current_streak,
    maxStreak: data.max_streak,
    lastPlayedDate: data.last_played_date,
    distribution: Array.isArray(data.distribution) ? (data.distribution as number[]) : EMPTY_STATS.distribution,
  };
}

async function readProgress(playerId: string, date: string) {
  const { data, error } = await supabaseAdmin
    .from("player_games")
    .select("guesses, guess_count, status")
    .eq("player_id", playerId)
    .eq("game_date", date)
    .maybeSingle();
  fail("read progress", error);
  return {
    guesses: (data?.guesses as unknown as Guess[] | undefined) ?? [],
    guessCount: data?.guess_count ?? 0,
    status: (data?.status as GameStatus | undefined) ?? "playing",
  };
}

function buildState(
  daily: DailyRow,
  progress: { guesses: Guess[]; status: GameStatus },
  stats: PlayerStats,
): DailyState {
  const finished = progress.status !== "playing";
  const visible = revealedReviewCount(progress.guesses.length, progress.status, daily.reviews.length);
  return {
    date: daily.game_date,
    dayNumber: dayNumber(daily.game_date),
    maxGuesses: 6,
    status: progress.status,
    guesses: progress.guesses,
    reviews: daily.reviews.slice(0, visible),
    totalReviews: daily.reviews.length,
    // The name leaves the server only once this player's game is over.
    answer: finished
      ? { appId: daily.app_id, name: daily.name, image: headerImage(daily.app_id), storeUrl: storeUrl(daily.app_id) }
      : null,
    stats,
  };
}

/**
 * Judges a guess against the answer on the server. For a wrong guess, Steam's franchise names for
 * both games are looked up so a game from the answer's series is marked as such.
 */
export async function judgeAgainst(
  guess: { appId: number | null; name: string },
  answer: { appId: number; name: string },
): Promise<Guess> {
  if (guess.appId === null || isCorrectGuess(guess, answer)) return judgeGuess(guess, answer);
  const franchises = await fetchFranchises([guess.appId, answer.appId]);
  const guessFranchises = franchises.get(guess.appId);
  const answerFranchises = franchises.get(answer.appId);
  return judgeGuess(guess, answer, {
    ...(guessFranchises ? { guess: guessFranchises } : {}),
    ...(answerFranchises ? { answer: answerFranchises } : {}),
  });
}

export function toError(error: unknown): GameError | null {
  if (error instanceof SteamError) return error.kind === "rate_limited" ? "steam_rate_limited" : "steam_unavailable";
  if (error instanceof NoGamesError) return "no_games";
  return null;
}

export async function loadDailyState(playerId: string): Promise<StateResult> {
  try {
    const daily = await ensureDailyGame(utcDateString());
    const [progress, stats] = await Promise.all([readProgress(playerId, daily.game_date), readStats(playerId)]);
    return { ok: true, state: buildState(daily, progress, stats) };
  } catch (error) {
    const known = toError(error);
    if (known) return { ok: false, error: known };
    throw error;
  }
}

export async function recordGuess(input: {
  playerId: string;
  date: string;
  appId: number | null;
  name: string;
  skip: boolean;
}): Promise<StateResult> {
  const today = utcDateString();
  if (input.date !== today) return { ok: false, error: "day_changed" };
  try {
    const daily = await ensureDailyGame(today);
    const { error: createError } = await supabaseAdmin
      .from("player_games")
      .upsert({ player_id: input.playerId, game_date: today }, { onConflict: "player_id,game_date", ignoreDuplicates: true });
    fail("start game", createError);

    let progress = await readProgress(input.playerId, today);
    if (progress.status === "playing") {
      const guess: Guess = input.skip
        ? { appId: null, name: "Skipped", correct: false, skipped: true }
        : await judgeAgainst(input, { appId: daily.app_id, name: daily.name });
      const guesses = [...progress.guesses, guess];
      const status = statusAfterGuess(guesses);
      // Only applies when no other request recorded a guess in the meantime.
      const { data: updated, error } = await supabaseAdmin
        .from("player_games")
        .update({
          guesses: guesses as unknown as Json[],
          guess_count: guesses.length,
          status,
          finished_at: status === "playing" ? null : new Date().toISOString(),
        })
        .eq("player_id", input.playerId)
        .eq("game_date", today)
        .eq("guess_count", progress.guessCount)
        .eq("status", "playing")
        .select("player_id");
      fail("save guess", error);

      if (updated && updated.length > 0) {
        progress = { guesses, guessCount: guesses.length, status };
        if (status !== "playing") {
          const next = applyResult(await readStats(input.playerId), today, status === "won", guesses.length);
          const { error: statsError } = await supabaseAdmin.from("player_stats").upsert({
            player_id: input.playerId,
            played: next.played,
            won: next.won,
            current_streak: next.currentStreak,
            max_streak: next.maxStreak,
            last_played_date: next.lastPlayedDate,
            distribution: next.distribution,
            updated_at: new Date().toISOString(),
          });
          fail("save stats", statsError);
        }
      } else {
        progress = await readProgress(input.playerId, today);
      }
    }
    return { ok: true, state: buildState(daily, progress, await readStats(input.playerId)) };
  } catch (error) {
    const known = toError(error);
    if (known) return { ok: false, error: known };
    throw error;
  }
}
