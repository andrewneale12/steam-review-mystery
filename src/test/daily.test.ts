import { describe, expect, it } from "vitest";
import {
  EMPTY_STATS,
  activeStreak,
  applyEndlessResult,
  applyResult,
  buildChallengeShareText,
  buildShareText,
  dayNumber,
  endlessCandidates,
  inSameSeries,
  isCorrectGuess,
  isSameSeries,
  judgeGuess,
  msUntilNextUtcDay,
  pickDailyGame,
  revealedReviewCount,
  statusAfterGuess,
  usableFranchises,
  utcDateString,
  winPercentage,
} from "@/lib/daily";
import type { Guess } from "@/lib/game-types";
import { redactTitle, selectReviews, type SteamReview } from "@/lib/reviews";

const wrong: Guess = { appId: 1, name: "Wrong", correct: false, skipped: false };
const right: Guess = { appId: 2, name: "Right", correct: true, skipped: false };
const pool = Array.from({ length: 40 }, (_, i) => ({ app_id: (i + 1) * 10 }));

describe("daily game selection", () => {
  it("uses the UTC calendar date, whatever the player's timezone", () => {
    expect(utcDateString(new Date("2026-12-16T23:59:59-05:00"))).toBe("2026-12-17");
    expect(msUntilNextUtcDay(new Date("2026-12-16T23:00:00Z"))).toBe(3_600_000);
  });

  it("gives every player the same game for a date, regardless of pool order", () => {
    const a = pickDailyGame("2026-12-20", pool, new Set());
    const b = pickDailyGame("2026-12-20", [...pool].reverse(), new Set());
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
  });

  it("never picks a recently used game while others remain", () => {
    const first = pickDailyGame("2026-12-20", pool, new Set());
    const recent = new Set([first!.app_id]);
    for (let d = 10; d < 30; d++) {
      expect(recent.has(pickDailyGame(`2027-01-${d}`, pool, recent)!.app_id)).toBe(false);
    }
  });

  it("numbers launch day as #1", () => {
    expect(dayNumber("2026-12-16")).toBe(1);
    expect(dayNumber("2026-12-25")).toBe(10);
  });
});

describe("guessing", () => {
  it("allows six guesses: playing until the sixth miss, won on a correct guess", () => {
    expect(statusAfterGuess(Array(5).fill(wrong))).toBe("playing");
    expect(statusAfterGuess(Array(6).fill(wrong))).toBe("lost");
    expect(statusAfterGuess([wrong, right])).toBe("won");
  });

  it("reveals one more review after every incorrect guess, and all when finished", () => {
    expect(revealedReviewCount(0, "playing", 6)).toBe(1);
    expect(revealedReviewCount(3, "playing", 6)).toBe(4);
    expect(revealedReviewCount(2, "won", 6)).toBe(6);
  });

  it("matches by Steam id or by the same title", () => {
    const answer = { appId: 620, name: "Portal 2" };
    expect(isCorrectGuess({ appId: 620, name: "anything" }, answer)).toBe(true);
    expect(isCorrectGuess({ appId: 999, name: "PORTAL 2™" }, answer)).toBe(true);
    expect(isCorrectGuess({ appId: 400, name: "Portal" }, answer)).toBe(false);
  });
});

describe("same-series guesses", () => {
  it("marks a wrong guess from the answer's series, and only those", () => {
    expect(isSameSeries("Portal", "Portal 2")).toBe(true);
    expect(isSameSeries("Fallout: New Vegas", "Fallout 4")).toBe(true);
    expect(isSameSeries("Half-Life: Alyx", "Half-Life 2")).toBe(true);
    expect(isSameSeries("The Elder Scrolls IV: Oblivion Game of the Year Edition", "The Elder Scrolls V: Skyrim Special Edition")).toBe(true);
    expect(isSameSeries("DARK SOULS™ II", "DARK SOULS™ III")).toBe(true);
    expect(isSameSeries("Resident Evil Village", "Resident Evil 4")).toBe(true);
    expect(isSameSeries("Left 4 Dead", "Left 4 Dead 2")).toBe(true);
    expect(isSameSeries("Portal Knights", "Portal 2")).toBe(false);
    expect(isSameSeries("Stray Gods: The Roleplaying Musical", "Stray")).toBe(false);
    expect(isSameSeries("Terraria", "Portal 2")).toBe(false);
  });

  it("stores a guess as correct, same series, or plain wrong", () => {
    const answer = { appId: 620, name: "Portal 2" };
    expect(judgeGuess({ appId: 620, name: "Portal 2" }, answer)).toMatchObject({ correct: true, sameSeries: false });
    expect(judgeGuess({ appId: 400, name: "Portal" }, answer)).toMatchObject({ correct: false, sameSeries: true });
    expect(judgeGuess({ appId: 105600, name: "Terraria" }, answer)).toMatchObject({ correct: false, sameSeries: false });
  });
});

describe("same-series guesses with Steam franchise data", () => {
  it("uses Steam's franchise when the titles alone would not match", () => {
    expect(isSameSeries("Yakuza: Like a Dragon", "Yakuza 0")).toBe(true);
    expect(isSameSeries("DOOM Eternal", "DOOM")).toBe(false);
    expect(inSameSeries({ name: "DOOM Eternal", franchises: ["DOOM"] }, { name: "DOOM", franchises: ["DOOM"] })).toBe(true);
    expect(
      inSameSeries(
        { name: "Ori and the Will of the Wisps", franchises: ["Ori"] },
        { name: "Ori and the Blind Forest: Definitive Edition", franchises: ["Ori"] },
      ),
    ).toBe(true);
    expect(
      inSameSeries(
        { name: "The Elder Scrolls IV: Oblivion", franchises: ["The Elder Scrolls"] },
        { name: "Skyrim VR", franchises: ["Skyrim", "the elder scrolls®"] },
      ),
    ).toBe(true);
  });

  it("still matches when Steam lists a franchise for only one game, or for neither", () => {
    expect(inSameSeries({ name: "The Witcher 3: Wild Hunt", franchises: [] }, { name: "Thronebreaker", franchises: ["THE WITCHER®"] })).toBe(true);
    expect(inSameSeries({ name: "Portal" }, { name: "Portal 2", franchises: ["Portal"] })).toBe(true);
    expect(inSameSeries({ name: "Left 4 Dead" }, { name: "Left 4 Dead 2" })).toBe(true);
  });

  it("keeps unrelated games apart", () => {
    expect(inSameSeries({ name: "Terraria" }, { name: "Portal 2", franchises: ["Portal"] })).toBe(false);
    expect(inSameSeries({ name: "Portal Knights" }, { name: "Portal 2", franchises: ["Portal"] })).toBe(false);
    expect(inSameSeries({ name: "Hades", franchises: ["Hades"] }, { name: "Persona 5 Royal", franchises: ["Persona"] })).toBe(false);
  });

  it("ignores a franchise that is only the publisher or developer", () => {
    expect(usableFranchises(["Valve", "Half-Life"], ["Valve"])).toEqual(["Half-Life"]);
    expect(usableFranchises(["SEGA®"], ["SEGA"])).toEqual([]);
  });

  it("marks the stored guess yellow from franchise data", () => {
    const answer = { appId: 379720, name: "DOOM" };
    const guess = { appId: 782330, name: "DOOM Eternal" };
    expect(judgeGuess(guess, answer)).toMatchObject({ correct: false, sameSeries: false });
    expect(judgeGuess(guess, answer, { guess: ["DOOM"], answer: ["DOOM"] })).toMatchObject({ correct: false, sameSeries: true });
  });
});

describe("player statistics", () => {
  it("tracks played, won, win percentage and streaks across days", () => {
    let s = applyResult(EMPTY_STATS, "2026-12-16", true, 2);
    s = applyResult(s, "2026-12-17", true, 4);
    expect(s).toMatchObject({ played: 2, won: 2, currentStreak: 2, maxStreak: 2 });
    s = applyResult(s, "2026-12-18", false, 6);
    expect(s).toMatchObject({ played: 3, won: 2, currentStreak: 0, maxStreak: 2 });
    expect(winPercentage(s)).toBe(67);
    expect(s.distribution).toEqual([0, 1, 0, 1, 0, 0]);
  });

  it("restarts the streak after a missed day and never counts a day twice", () => {
    let s = applyResult(EMPTY_STATS, "2026-12-16", true, 1);
    expect(applyResult(s, "2026-12-16", true, 1)).toEqual(s);
    expect(activeStreak(s, "2026-12-17")).toBe(1);
    expect(activeStreak(s, "2026-12-18")).toBe(0);
    s = applyResult(s, "2026-12-18", true, 3);
    expect(s.currentStreak).toBe(1);
  });
});

describe("endless mode", () => {
  it("never uses today's or an upcoming daily game, and avoids recent games while others remain", () => {
    const games = [{ app_id: 1 }, { app_id: 2 }, { app_id: 3 }];
    expect(endlessCandidates(games, new Set([1]), new Set([2]))).toEqual([{ app_id: 3 }]);
    expect(endlessCandidates(games, new Set([1]), new Set([2, 3]))).toEqual([{ app_id: 2 }, { app_id: 3 }]);
    expect(endlessCandidates(games, new Set([1, 2, 3]), new Set())).toEqual([]);
  });

  it("counts wins in a row and resets the streak on a loss", () => {
    let s = { played: 0, won: 0, currentStreak: 0, maxStreak: 0 };
    s = applyEndlessResult(applyEndlessResult(s, true), true);
    expect(s).toEqual({ played: 2, won: 2, currentStreak: 2, maxStreak: 2 });
    expect(applyEndlessResult(s, false)).toEqual({ played: 3, won: 2, currentStreak: 0, maxStreak: 2 });
  });
});

describe("sharing", () => {
  it("shares the result without naming the game", () => {
    const skipped: Guess = { appId: null, name: "Skipped", correct: false, skipped: true };
    const text = buildShareText({
      dayNumber: 12,
      guesses: [wrong, skipped, right],
      status: "won",
      streak: 4,
      url: "https://example.com",
    });
    expect(text).toBe("SteamGuess #12 3/6\n🟥⬛🟩⬜⬜⬜\n🔥 4 day streak\nhttps://example.com");
    const series: Guess = { appId: 3, name: "Sequel", correct: false, skipped: false, sameSeries: true };
    expect(buildShareText({ dayNumber: 1, guesses: [series, right], status: "won", streak: 1, url: "u" })).toContain("🟨🟩⬜");
    expect(text).not.toContain("Right");
  });

  it("shares an endless round as a link to the same game, without naming it", () => {
    const text = buildChallengeShareText({ guesses: [wrong, right], status: "won", url: "https://example.com/challenge/abc" });
    expect(text).toBe(
      "SteamGuess Endless 2/6\n🟥🟩⬜⬜⬜⬜\nCan you guess the same game?\nhttps://example.com/challenge/abc",
    );
    expect(text).not.toContain("Right");
  });
});

describe("reviews", () => {
  it("hides the game's title inside review text", () => {
    const { text, count } = redactTitle("Portal 2 is great. portal changed puzzles forever.", "Portal 2");
    expect(text).not.toMatch(/portal/i);
    expect(count).toBe(2);
    expect(redactTitle("I love The Witcher 3 a lot", "The Witcher 3: Wild Hunt").text).not.toMatch(/witcher/i);
  });

  it("keeps readable reviews, includes a negative one and never leaks the title", () => {
    const body = "This is a thoughtful review about puzzles, pacing and the writing in general.";
    const raw: SteamReview[] = [
      ...Array.from({ length: 8 }, (_, i) => ({
        recommendationid: `p${i}`,
        review: `${body} Number ${i}. Portal 2 rocks.`,
        voted_up: true,
        votes_up: 100 - i,
      })),
      { recommendationid: "n", review: `${body} I did not enjoy it at all.`, voted_up: false, votes_up: 1 },
      { recommendationid: "t", review: "---{ Graphics }---\n☐ Good ☑ Bad and more words here to be long", votes_up: 999 },
      { recommendationid: "s", review: "good", votes_up: 999 },
    ];
    const picked = selectReviews(raw, "Portal 2");
    expect(picked).toHaveLength(6);
    expect(picked.some((r) => !r.recommended)).toBe(true);
    expect(picked.every((r) => !/portal/i.test(r.text))).toBe(true);
    expect(picked.map((r) => r.id)).not.toContain("t");
    expect(picked.map((r) => r.id)).not.toContain("s");
  });
});
