import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadChallengeState, loadEndlessState, nextEndlessRound, recordEndlessGuess } from "./endless.server";
import type { SearchResponse } from "./game-types";
import { loadDailyState, recordGuess } from "./game.server";
import { SteamError, searchSteam } from "./steam.server";

const playerId = z.string().uuid();

export const getDailyState = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ playerId }).parse(d))
  .handler(async ({ data }) => loadDailyState(data.playerId));

export const submitGuess = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        playerId,
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        appId: z.number().int().positive().nullable(),
        name: z.string().trim().max(200),
        skip: z.boolean(),
      })
      .refine((v) => v.skip || v.name.length > 0, "A guess needs a game")
      .parse(d),
  )
  .handler(async ({ data }) => recordGuess(data));

export const getEndlessState = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ playerId }).parse(d))
  .handler(async ({ data }) => loadEndlessState(data.playerId));

export const getChallengeState = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ playerId, roundId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => loadChallengeState(data.playerId, data.roundId));

export const startEndlessRound = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ playerId }).parse(d))
  .handler(async ({ data }) => nextEndlessRound(data.playerId));

export const submitEndlessGuess = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        playerId,
        roundId: z.string().uuid(),
        appId: z.number().int().positive().nullable(),
        name: z.string().trim().max(200),
        skip: z.boolean(),
      })
      .refine((v) => v.skip || v.name.length > 0, "A guess needs a game")
      .parse(d),
  )
  .handler(async ({ data }) => recordEndlessGuess(data));

export const searchGames = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ term: z.string().trim().min(2).max(80) }).parse(d))
  .handler(async ({ data }): Promise<SearchResponse> => {
    try {
      return { results: await searchSteam(data.term), error: null };
    } catch (error) {
      if (error instanceof SteamError) {
        return { results: [], error: error.kind === "rate_limited" ? "steam_rate_limited" : "steam_unavailable" };
      }
      throw error;
    }
  });
