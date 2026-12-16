import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { addDays, dayNumber, daysBetween, utcDateString } from "./daily";
import { MIN_REVIEWS, REPEAT_WINDOW_DAYS, type Review } from "./game-types";
import { gamesUsedAround } from "./game.server";
import { SteamError, fetchGameReviews } from "./steam.server";

import type { AdminOverview, AdminResult, PreviewResult } from "./admin-types";

const UPCOMING_DAYS = 21;
const PAST_DAYS = 30;

function fail(context: string, error: { message: string } | null): void {
  if (error) throw new Error(`${context}: ${error.message}`);
}

function steamMessage(error: SteamError): string {
  return error.kind === "rate_limited"
    ? "Steam is limiting requests right now. Wait a minute and try again."
    : "Steam didn't respond. Try again in a moment.";
}

export async function loadOverview(): Promise<AdminOverview> {
  const today = utcDateString();
  const [{ data: days, error: daysError }, { data: pool, error: poolError }, { data: uses, error: usesError }] =
    await Promise.all([
      supabaseAdmin
        .from("daily_games")
        .select("game_date, app_id, name, source")
        .gte("game_date", addDays(today, -PAST_DAYS))
        .lte("game_date", addDays(today, UPCOMING_DAYS))
        .order("game_date"),
      supabaseAdmin.from("games").select("app_id, name, tier, active").order("name").limit(1000),
      supabaseAdmin.from("daily_games").select("app_id, game_date").order("game_date", { ascending: false }).limit(1000),
    ]);
  fail("read schedule", daysError);
  fail("read pool", poolError);
  fail("read usage", usesError);

  const byDate = new Map((days ?? []).map((d) => [d.game_date, d]));
  const toDay = (date: string): AdminOverview["upcoming"][number] => {
    const row = byDate.get(date);
    return {
      date,
      dayNumber: dayNumber(date),
      game: row ? { appId: row.app_id, name: row.name, source: row.source } : null,
    };
  };
  const lastUsed = new Map<number, string>();
  for (const u of uses ?? []) if (!lastUsed.has(u.app_id)) lastUsed.set(u.app_id, u.game_date);

  return {
    today,
    upcoming: Array.from({ length: UPCOMING_DAYS + 1 }, (_, i) => toDay(addDays(today, i))),
    past: (days ?? [])
      .filter((d) => d.game_date < today)
      .map((d) => toDay(d.game_date))
      .reverse(),
    pool: (pool ?? []).map((g) => ({
      appId: g.app_id,
      name: g.name,
      tier: g.tier,
      active: g.active,
      lastUsed: lastUsed.get(g.app_id) ?? null,
    })),
  };
}

/** Fetches the reviews players would see, and says whether the game was used too recently for that date. */
export async function previewGame(appId: number, name: string, date: string): Promise<PreviewResult> {
  try {
    const [reviews, used] = await Promise.all([fetchGameReviews(appId, name), gamesUsedAround(date)]);
    return { ok: true, reviews, conflictDate: used.get(appId) ?? null };
  } catch (error) {
    if (error instanceof SteamError) return { ok: false, message: steamMessage(error) };
    throw error;
  }
}

export async function scheduleGame(date: string, appId: number, name: string): Promise<AdminResult> {
  const today = utcDateString();
  if (date <= today) return { ok: false, message: "Only future days can be scheduled; today's game is already live." };
  if (daysBetween(today, date) > 365) return { ok: false, message: "Pick a date within the next year." };

  const conflict = (await gamesUsedAround(date)).get(appId);
  if (conflict) {
    return {
      ok: false,
      message: `${name} is the game on ${conflict}. Games can't repeat within ${REPEAT_WINDOW_DAYS} days.`,
    };
  }
  let reviews: Review[];
  try {
    reviews = await fetchGameReviews(appId, name);
  } catch (error) {
    if (error instanceof SteamError) return { ok: false, message: steamMessage(error) };
    throw error;
  }
  if (reviews.length < MIN_REVIEWS) {
    return { ok: false, message: `${name} has too few readable English reviews to make a good puzzle.` };
  }
  const { error } = await supabaseAdmin
    .from("daily_games")
    .upsert({ game_date: date, app_id: appId, name, source: "admin", reviews: reviews as unknown as Json });
  fail("schedule game", error);
  return { ok: true };
}

export async function unscheduleGame(date: string): Promise<AdminResult> {
  if (date <= utcDateString()) return { ok: false, message: "Today's and past games can't be removed." };
  const { error } = await supabaseAdmin.from("daily_games").delete().eq("game_date", date);
  fail("unschedule game", error);
  return { ok: true };
}

export async function savePoolGame(appId: number, name: string, tier: string): Promise<AdminResult> {
  const { error } = await supabaseAdmin.from("games").upsert({ app_id: appId, name, tier, active: true });
  fail("save pool game", error);
  return { ok: true };
}

export async function setPoolGameActive(appId: number, active: boolean): Promise<AdminResult> {
  const { error } = await supabaseAdmin.from("games").update({ active }).eq("app_id", appId);
  fail("update pool game", error);
  return { ok: true };
}
