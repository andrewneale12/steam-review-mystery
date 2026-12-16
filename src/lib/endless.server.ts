import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { applyEndlessResult, endlessCandidates, isCorrectGuess, revealedReviewCount, statusAfterGuess, utcDateString } from "./daily";
import {
  MAX_GUESSES,
  MIN_REVIEWS,
  headerImage,
  storeUrl,
  type EndlessResult,
  type EndlessState,
  type EndlessStats,
  type GameStatus,
  type Guess,
  type Review,
} from "./game-types";
import { NoGamesError, fail, toError } from "./game.server";
import { SteamError, fetchGameReviews } from "./steam.server";

// Endless rounds follow the same secrecy rule as the daily game: the round's answer stays on the
// server until that round is over.

const REVIEW_CACHE_MS = 7 * 86_400_000;
const RECENT_ROUNDS = 80;

type Round = {
  id: string;
  app_id: number;
  name: string;
  reviews: Review[];
  guesses: Guess[];
  guessCount: number;
  status: GameStatus;
};

async function latestRound(playerId: string): Promise<Round | null> {
  const { data, error } = await supabaseAdmin
    .from("endless_rounds")
    .select("id, app_id, name, reviews, guesses, guess_count, status")
    .eq("player_id", playerId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(1)
    .maybeSingle();
  fail("read endless round", error);
  if (!data) return null;
  return {
    id: data.id,
    app_id: data.app_id,
    name: data.name,
    reviews: data.reviews as unknown as Review[],
    guesses: data.guesses as unknown as Guess[],
    guessCount: data.guess_count,
    status: data.status as GameStatus,
  };
}

async function readStats(playerId: string): Promise<EndlessStats> {
  const { data, error } = await supabaseAdmin
    .from("player_stats")
    .select("endless_played, endless_won, endless_streak, endless_max_streak")
    .eq("player_id", playerId)
    .maybeSingle();
  fail("read endless stats", error);
  return {
    played: data?.endless_played ?? 0,
    won: data?.endless_won ?? 0,
    currentStreak: data?.endless_streak ?? 0,
    maxStreak: data?.endless_max_streak ?? 0,
  };
}

/** A pool game's reviews, saved on the game for a week so rounds don't each ask Steam. */
async function poolGameReviews(game: {
  app_id: number;
  name: string;
  reviews: Json | null;
  reviews_fetched_at: string | null;
}): Promise<Review[]> {
  const fresh = game.reviews_fetched_at !== null && Date.now() - Date.parse(game.reviews_fetched_at) < REVIEW_CACHE_MS;
  if (fresh && Array.isArray(game.reviews)) return game.reviews as unknown as Review[];
  const reviews = await fetchGameReviews(game.app_id, game.name);
  const { error } = await supabaseAdmin
    .from("games")
    .update({ reviews: reviews as unknown as Json, reviews_fetched_at: new Date().toISOString() })
    .eq("app_id", game.app_id);
  fail("save game reviews", error);
  return reviews;
}

async function createRound(playerId: string): Promise<Round> {
  const [{ data: pool, error: poolError }, { data: daily, error: dailyError }, { data: recent, error: recentError }] =
    await Promise.all([
      supabaseAdmin.from("games").select("app_id, name, reviews, reviews_fetched_at").eq("active", true).limit(1000),
      supabaseAdmin.from("daily_games").select("app_id").gte("game_date", utcDateString()),
      supabaseAdmin
        .from("endless_rounds")
        .select("app_id")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(RECENT_ROUNDS),
    ]);
  fail("read game pool", poolError);
  fail("read daily games", dailyError);
  fail("read recent rounds", recentError);

  const recentIds = (recent ?? []).map((r) => r.app_id).slice(0, Math.floor((pool ?? []).length / 2));
  const candidates = endlessCandidates(pool ?? [], new Set((daily ?? []).map((d) => d.app_id)), new Set(recentIds));
  if (candidates.length === 0) throw new NoGamesError("No games available for endless mode");

  // Random order; a game with too few usable reviews is passed over.
  const order = candidates.map((game) => ({ game, key: Math.random() })).sort((a, b) => a.key - b.key);
  for (const { game } of order.slice(0, 4)) {
    const reviews = await poolGameReviews(game);
    if (reviews.length < MIN_REVIEWS) continue;
    const { data, error } = await supabaseAdmin
      .from("endless_rounds")
      .insert({ player_id: playerId, app_id: game.app_id, name: game.name, reviews: reviews as unknown as Json[] })
      .select("id")
      .single();
    fail("start endless round", error);
    return { id: data?.id ?? "", app_id: game.app_id, name: game.name, reviews, guesses: [], guessCount: 0, status: "playing" };
  }
  throw new SteamError("unavailable");
}

function buildState(round: Round, stats: EndlessStats): EndlessState {
  const finished = round.status !== "playing";
  const visible = revealedReviewCount(round.guesses.length, round.status, round.reviews.length);
  return {
    roundId: round.id,
    roundNumber: stats.played + (finished ? 0 : 1),
    maxGuesses: MAX_GUESSES,
    status: round.status,
    guesses: round.guesses,
    reviews: round.reviews.slice(0, visible),
    totalReviews: round.reviews.length,
    answer: finished
      ? { appId: round.app_id, name: round.name, image: headerImage(round.app_id), storeUrl: storeUrl(round.app_id) }
      : null,
    stats,
  };
}

async function guarded(run: () => Promise<EndlessState>): Promise<EndlessResult> {
  try {
    return { ok: true, state: await run() };
  } catch (error) {
    const known = toError(error);
    if (known) return { ok: false, error: known };
    throw error;
  }
}

/** The player's current endless round, starting their first one when they have none. */
export function loadEndlessState(playerId: string): Promise<EndlessResult> {
  return guarded(async () => {
    const round = (await latestRound(playerId)) ?? (await createRound(playerId));
    return buildState(round, await readStats(playerId));
  });
}

/** Starts the next round. An unfinished round is returned as it is: it can't be swapped for an easier one. */
export function nextEndlessRound(playerId: string): Promise<EndlessResult> {
  return guarded(async () => {
    const current = await latestRound(playerId);
    const round = current && current.status === "playing" ? current : await createRound(playerId);
    return buildState(round, await readStats(playerId));
  });
}

export async function recordEndlessGuess(input: {
  playerId: string;
  roundId: string;
  appId: number | null;
  name: string;
  skip: boolean;
}): Promise<EndlessResult> {
  const current = await latestRound(input.playerId);
  if (!current || current.id !== input.roundId) return { ok: false, error: "round_changed" };
  return guarded(async () => {
    let round = current;
    if (round.status === "playing") {
      const correct = !input.skip && isCorrectGuess(input, { appId: round.app_id, name: round.name });
      const guess: Guess = input.skip
        ? { appId: null, name: "Skipped", correct: false, skipped: true }
        : { appId: input.appId, name: input.name, correct, skipped: false };
      const guesses = [...round.guesses, guess];
      const status = statusAfterGuess(guesses);
      // Only applies when no other request recorded a guess in the meantime.
      const { data: updated, error } = await supabaseAdmin
        .from("endless_rounds")
        .update({
          guesses: guesses as unknown as Json[],
          guess_count: guesses.length,
          status,
          finished_at: status === "playing" ? null : new Date().toISOString(),
        })
        .eq("id", round.id)
        .eq("guess_count", round.guessCount)
        .eq("status", "playing")
        .select("id");
      fail("save endless guess", error);

      if (updated && updated.length > 0) {
        round = { ...round, guesses, guessCount: guesses.length, status };
        if (status !== "playing") {
          const next = applyEndlessResult(await readStats(input.playerId), status === "won");
          const { error: statsError } = await supabaseAdmin.from("player_stats").upsert({
            player_id: input.playerId,
            endless_played: next.played,
            endless_won: next.won,
            endless_streak: next.currentStreak,
            endless_max_streak: next.maxStreak,
            updated_at: new Date().toISOString(),
          });
          fail("save endless stats", statsError);
        }
      } else {
        round = (await latestRound(input.playerId)) ?? round;
      }
    }
    return buildState(round, await readStats(input.playerId));
  });
}
