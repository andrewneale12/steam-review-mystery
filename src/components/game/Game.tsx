import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  CircleHelp,
  Clock,
  ExternalLink,
  Flame,
  Infinity as InfinityIcon,
  Loader2,
  RefreshCw,
  Share2,
  SkipForward,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { usePlayerId } from "@/hooks/use-player-id";
import { activeStreak, buildChallengeShareText, buildShareText, formatCountdown, msUntilNextUtcDay, utcDateString } from "@/lib/daily";
import { getChallengeState, getDailyState, getEndlessState, startEndlessRound, submitEndlessGuess, submitGuess } from "@/lib/game.functions";
import type { DailyState, EndlessResult, GameError, Guess, SearchResult, StateResult } from "@/lib/game-types";
import { cn } from "@/lib/utils";
import { GameSearch } from "./GameSearch";
import { Logo } from "./Logo";
import { LockedReview, ReviewCard } from "./ReviewCard";
import { EndlessStatsPanel, StatsPanel } from "./StatsPanel";

const ERROR_TEXT: Record<GameError, { title: string; body: string }> = {
  steam_rate_limited: {
    title: "Steam is busy",
    body: "Steam is limiting requests right now. The reviews will load if you try again in a minute.",
  },
  steam_unavailable: {
    title: "Couldn't reach Steam",
    body: "Steam didn't answer, so the reviews couldn't be loaded. Try again in a moment.",
  },
  round_changed: { title: "This round has moved on", body: "Loading your current game…" },
  challenge_not_found: {
    title: "This link doesn't lead to a game",
    body: "The shared game couldn't be found. Ask for the link again, or start your own endless run.",
  },
  challenge_unavailable: {
    title: "This shared game is on hold",
    body: "Its game is part of the daily challenge right now, so it can't be played from a link until that day has passed.",
  },
  day_changed: { title: "A new day has started", body: "Loading the new mystery game…" },
  no_games: { title: "No game today", body: "There are no games in the pool yet. Check back soon." },
};

function Countdown({ className }: { className?: string }) {
  const now = useNow();
  return (
    <span className={cn("font-display font-bold tabular-nums tracking-wider", className)} aria-live="off">
      {now ? formatCountdown(msUntilNextUtcDay(now)) : "--:--:--"}
    </span>
  );
}

function GuessPips({ guesses, max }: { guesses: readonly Guess[]; max: number }) {
  return (
    <ol className="flex gap-1.5" aria-label={`${guesses.length} of ${max} guesses used`}>
      {Array.from({ length: max }, (_, i) => {
        const g = guesses[i];
        return (
          <li
            key={i}
            className={cn(
              "h-2 flex-1 rounded-full bg-surface",
              g?.correct && "bg-success",
              g && !g.correct && (g.skipped ? "bg-muted-foreground/60" : g.sameSeries ? "bg-warning" : "bg-negative"),
            )}
          />
        );
      })}
    </ol>
  );
}

function GuessHistory({ guesses }: { guesses: readonly Guess[] }) {
  if (guesses.length === 0) return null;
  return (
    <ol className="space-y-1.5" aria-label="Your guesses">
      {guesses.map((g, i) => (
        <li
          key={i}
          className={cn(
            "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md border px-3 py-2 text-sm",
            g.correct
              ? "border-success/50 bg-success/10 text-foreground"
              : g.sameSeries
                ? "border-warning/50 bg-warning/10 text-foreground"
                : "bg-background/40 text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded-full",
              g.correct
                ? "bg-success text-success-foreground"
                : g.skipped
                  ? "bg-muted-foreground/30"
                  : g.sameSeries
                    ? "bg-warning text-warning-foreground"
                    : "bg-negative/25 text-negative",
            )}
          >
            {g.correct ? <Check className="size-3.5" /> : g.skipped ? <SkipForward className="size-3" /> : <X className="size-3.5" />}
          </span>
          <span className={cn("truncate", g.skipped && "italic")}>{g.name}</span>
          {g.sameSeries && <span className="shrink-0 text-xs font-medium text-warning">Same series</span>}
        </li>
      ))}
    </ol>
  );
}

function HowToPlay({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const steps = [
    "Read a real Steam review of today's mystery game.",
    "Search for any game on Steam and lock in your guess.",
    "Every wrong guess or skip unlocks another review. You get six guesses.",
    "A wrong guess turns yellow when it's from the same series as the answer.",
    "The game's title is hidden inside reviews as █████.",
    "A new daily game arrives for everyone at midnight UTC. Win on consecutive days to build a streak.",
    "Want more? Endless mode gives you a new game whenever you finish one, with its own win streak.",
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl tracking-wide">How to play</DialogTitle>
          <DialogDescription>Guess the Steam game from what players wrote about it.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3">
          {steps.map((step, i) => (
            <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 text-sm leading-relaxed">
              <span className="flex size-6 items-center justify-center rounded-full bg-gradient-primary font-display text-sm font-bold text-primary-foreground">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

function ResultPanel({
  state,
  label,
  lostTitle,
  actions,
  footer,
}: {
  state: Pick<DailyState, "status" | "guesses" | "answer">;
  label: string;
  lostTitle: string;
  actions: ReactNode;
  footer: ReactNode;
}) {
  const [imageOk, setImageOk] = useState(true);
  const answer = state.answer;
  if (!answer) return null;
  const won = state.status === "won";
  return (
    <section
      aria-label="Result"
      className={cn(
        "animate-in fade-in zoom-in-95 overflow-hidden rounded-lg border bg-card shadow-panel duration-500",
        won ? "border-success/50" : "border-negative/50",
      )}
    >
      <div className={cn("px-4 py-3 text-center", won ? "bg-success/15" : "bg-negative/15")}>
        <p className={cn("font-display text-sm font-semibold uppercase tracking-[0.25em]", won ? "text-success" : "text-negative")}>
          {won ? "Correct" : "Out of guesses"}
        </p>
        <h2 className="font-display text-3xl font-bold tracking-wide text-accent-foreground">
          {won
            ? state.guesses.length === 1
              ? "First try!"
              : `Solved in ${state.guesses.length} guesses`
            : lostTitle}
        </h2>
      </div>
      {imageOk && (
        <img
          src={answer.image}
          alt={`${answer.name} cover art`}
          width={460}
          height={215}
          fetchPriority="high"
          onError={() => setImageOk(false)}
          className="aspect-[460/215] w-full bg-muted object-cover"
        />
      )}
      <div className="space-y-4 p-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
          <p className="font-display text-2xl font-bold leading-tight text-accent-foreground">{answer.name}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">{actions}</div>
        <a
          href={answer.storeUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          View on Steam <ExternalLink className="size-3.5" />
        </a>
        {footer}
      </div>
    </section>
  );
}

function LoadingGame() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]" aria-busy="true" aria-label="Loading today's game">
      <div className="space-y-3 lg:order-1">
        <Skeleton className="h-56 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </div>
      <Skeleton className="h-64 w-full rounded-lg lg:order-2" />
    </div>
  );
}

const PRIMARY_BUTTON = "bg-gradient-primary font-display text-base font-bold tracking-wide text-primary-foreground hover:opacity-90";

function ModeSwitch({ mode }: { mode: "daily" | "endless" }) {
  const item = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-display text-base font-semibold tracking-wide transition-colors",
      active ? "bg-gradient-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
    );
  return (
    <nav aria-label="Game mode" className="mt-5 inline-flex rounded-full border bg-card/70 p-1">
      <Link to="/" className={item(mode === "daily")} aria-current={mode === "daily" ? "page" : undefined}>
        <CalendarDays className="size-4" aria-hidden="true" /> Daily
      </Link>
      <Link to="/endless" className={item(mode === "endless")} aria-current={mode === "endless" ? "page" : undefined}>
        <InfinityIcon className="size-4" aria-hidden="true" /> Endless
      </Link>
    </nav>
  );
}

/** `challengeId` is the round id from a share link: the visitor plays that same game. */
export function Game({ mode, challengeId }: { mode: "daily" | "endless"; challengeId?: string }) {
  const playerId = usePlayerId();
  const queryClient = useQueryClient();
  const loadDaily = useServerFn(getDailyState);
  const loadEndless = useServerFn(getEndlessState);
  const loadChallenge = useServerFn(getChallengeState);
  const sendGuess = useServerFn(submitGuess);
  const sendEndlessGuess = useServerFn(submitEndlessGuess);
  const startRound = useServerFn(startEndlessRound);
  const now = useNow();
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [searchKey, setSearchKey] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const dailyKey = useMemo(() => ["daily-state", playerId], [playerId]);
  const endlessKey = useMemo(() => ["endless-state", playerId, challengeId ?? "run"], [playerId, challengeId]);
  const queryKey = mode === "daily" ? dailyKey : endlessKey;

  const dailyQuery = useQuery({
    queryKey: dailyKey,
    queryFn: () => loadDaily({ data: { playerId: playerId ?? "" } }),
    enabled: playerId !== null && mode === "daily",
    staleTime: 30_000,
    retry: 1,
  });
  const endlessQuery = useQuery({
    queryKey: endlessKey,
    queryFn: () =>
      challengeId
        ? loadChallenge({ data: { playerId: playerId ?? "", roundId: challengeId } })
        : loadEndless({ data: { playerId: playerId ?? "" } }),
    enabled: playerId !== null && mode === "endless",
    staleTime: 30_000,
    retry: 1,
  });
  const query = mode === "daily" ? dailyQuery : endlessQuery;
  const result = query.data;
  const daily = mode === "daily" && dailyQuery.data?.ok ? dailyQuery.data.state : null;
  const endless = mode === "endless" && endlessQuery.data?.ok ? endlessQuery.data.state : null;
  const state = daily ?? endless;

  // First visit on this device: explain the game once.
  useEffect(() => {
    try {
      if (!window.localStorage.getItem("steamguess:seen-help")) {
        window.localStorage.setItem("steamguess:seen-help", "1");
        setShowHelp(true);
      }
    } catch {
      // Storage blocked: skip the intro.
    }
  }, []);

  // When the UTC day rolls over while the page is open, load the new daily game.
  const rolledFor = useRef<string | null>(null);
  const today = now ? utcDateString(now) : null;
  useEffect(() => {
    if (!daily || !today || today === daily.date || rolledFor.current === today) return;
    rolledFor.current = today;
    void queryClient.invalidateQueries({ queryKey: dailyKey });
  }, [daily, today, queryClient, dailyKey]);

  function resetSearch() {
    setSelected(null);
    setSearchKey((k) => k + 1);
  }

  const guess = useMutation({
    mutationFn: (input: { game: SearchResult | null }): Promise<StateResult | EndlessResult> => {
      const answer = { appId: input.game?.appId ?? null, name: input.game?.name ?? "", skip: input.game === null };
      if (playerId && daily) return sendGuess({ data: { playerId, date: daily.date, ...answer } });
      if (playerId && endless) return sendEndlessGuess({ data: { playerId, roundId: endless.roundId, ...answer } });
      throw new Error("Game not loaded");
    },
    onSuccess: (res) => {
      if (res.ok) {
        // A guess result doesn't repeat how the sharer did; keep what the link told us.
        const next = endless && "roundId" in res.state ? { ...res, state: { ...res.state, challenger: endless.challenger } } : res;
        queryClient.setQueryData(queryKey, next);
        resetSearch();
      } else if (res.error === "day_changed" || res.error === "round_changed") {
        toast.info(res.error === "day_changed" ? "A new day has started — loading the new game." : "Loading your current game.");
        void queryClient.invalidateQueries({ queryKey });
      } else {
        toast.error(ERROR_TEXT[res.error].title, { description: "Your guess wasn't counted. Try again in a moment." });
      }
    },
    onError: () => toast.error("That guess didn't go through", { description: "Check your connection and try again." }),
  });

  const nextRound = useMutation({
    mutationFn: () => startRound({ data: { playerId: playerId ?? "" } }),
    onSuccess: (res) => {
      if (res.ok) {
        queryClient.setQueryData(endlessKey, res);
        resetSearch();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        toast.error(ERROR_TEXT[res.error].title, { description: "The next game couldn't be loaded. Try again in a moment." });
      }
    },
    onError: () => toast.error("The next game couldn't be loaded", { description: "Check your connection and try again." }),
  });

  const guessedIds = useMemo(() => {
    const ids = new Set<number>();
    for (const g of state?.guesses ?? []) if (g.appId !== null) ids.add(g.appId);
    return ids;
  }, [state]);

  async function share() {
    if (!state) return;
    const text = daily
      ? buildShareText({
          dayNumber: daily.dayNumber,
          guesses: daily.guesses,
          status: daily.status,
          streak: activeStreak(daily.stats, daily.date),
          url: window.location.origin,
        })
      : buildChallengeShareText({
          guesses: state.guesses,
          status: state.status,
          url: `${window.location.origin}/challenge/${endless?.roundId ?? ""}`,
        });
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success(daily ? "Result copied" : "Result and link copied", {
        description: daily ? "Paste it anywhere to share." : "Whoever opens the link plays this same game.",
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Couldn't copy the result", { description: text });
    }
  }

  const playing = state?.status === "playing";
  const streak = daily ? activeStreak(daily.stats, daily.date) : (endless?.stats.currentStreak ?? 0);
  const guessesLeft = state ? state.maxGuesses - state.guesses.length : 0;
  const error: GameError | "unknown" | null = query.isError ? "unknown" : result && !result.ok ? result.error : null;
  const statsButton = (
    <Button variant="secondary" onClick={() => setShowStats(true)} className="font-display text-base font-semibold tracking-wide">
      <BarChart3 /> Statistics
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-col items-center pt-5 sm:pt-8">
        <div className="flex w-full items-center justify-between">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border bg-card/70 px-3 py-1.5 text-sm"
            title={mode === "daily" ? "Daily streak" : "Endless win streak"}
          >
            <Flame className={cn("size-4", streak > 0 ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
            <span className="font-display font-bold text-accent-foreground">{streak}</span>
            <span className="text-muted-foreground">{mode === "daily" ? "day streak" : "win streak"}</span>
          </span>
          <nav className="flex gap-1" aria-label="Game menu">
            <Button variant="ghost" size="sm" onClick={() => setShowHelp(true)}>
              <CircleHelp /> <span className="hidden sm:inline">How to play</span>
              <span className="sr-only sm:hidden">How to play</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setShowStats(true)} disabled={!state}>
              <BarChart3 /> <span className="hidden sm:inline">Statistics</span>
              <span className="sr-only sm:hidden">Statistics</span>
            </Button>
          </nav>
        </div>
        <h1 className="mt-6 sm:mt-8">
          <Logo />
        </h1>
        <p className="mt-3 max-w-md text-center text-sm text-muted-foreground sm:text-base">
          {mode === "daily"
            ? "Name today's mystery Steam game from real player reviews."
            : challengeId
              ? "Someone sent you this one: the same game and the same reviews they played."
              : "Keep guessing: a new mystery Steam game as soon as you finish one."}
        </p>
        <ModeSwitch mode={mode} />
        <div className="mt-4 inline-flex items-center gap-3 rounded-full border bg-card/70 px-4 py-2">
          {mode === "daily" ? (
            <>
              <Clock className="size-4 text-primary" aria-hidden="true" />
              <span className="text-sm text-muted-foreground">
                {daily ? `Daily #${daily.dayNumber}` : "Daily challenge"} · next game in
              </span>
              <Countdown className="text-lg text-accent-foreground" />
            </>
          ) : (
            <>
              <InfinityIcon className="size-4 text-primary" aria-hidden="true" />
              <span className="text-sm text-muted-foreground">{challengeId ? "Shared game" : "Endless mode"}</span>
              <span className="font-display text-lg font-bold tracking-wider text-accent-foreground">
                {challengeId
                  ? endless?.challenger
                    ? endless.challenger.won
                      ? `Beat ${endless.challenger.guesses}/${endless.maxGuesses}`
                      : "They missed it"
                    : "Challenge"
                  : endless
                    ? `Game ${endless.roundNumber}`
                    : "Game –"}
              </span>
            </>
          )}
        </div>
      </header>

      <main className="mt-8">
        {error ? (
          <div role="alert" className="mx-auto max-w-md rounded-lg border bg-card p-6 text-center shadow-panel">
            <h2 className="font-display text-2xl font-bold tracking-wide text-accent-foreground">
              {error === "unknown" ? "Something went wrong" : ERROR_TEXT[error].title}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {error === "unknown" ? "The game couldn't be loaded. Check your connection and try again." : ERROR_TEXT[error].body}
            </p>
            {error === "challenge_not_found" || error === "challenge_unavailable" ? (
              <Button className="mt-4" asChild>
                <Link to="/endless">
                  <InfinityIcon /> Play Endless
                </Link>
              </Button>
            ) : (
              <Button className="mt-4" onClick={() => void query.refetch()} disabled={query.isFetching}>
                {query.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />} Try again
              </Button>
            )}
          </div>
        ) : !state ? (
          <LoadingGame />
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <aside className="space-y-4 lg:sticky lg:top-5 lg:order-2">
              {playing ? (
                <section aria-label="Make a guess" className="space-y-3 rounded-lg border bg-card p-4 shadow-panel">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-xl font-bold tracking-wide text-accent-foreground">What's the game?</h2>
                    <span className="text-sm text-muted-foreground">
                      {guessesLeft} {guessesLeft === 1 ? "guess" : "guesses"} left
                    </span>
                  </div>
                  <GuessPips guesses={state.guesses} max={state.maxGuesses} />
                  <GameSearch
                    key={searchKey}
                    selected={selected}
                    onSelect={setSelected}
                    onSubmit={() => selected && !guess.isPending && guess.mutate({ game: selected })}
                    disabledIds={guessedIds}
                    disabled={guess.isPending}
                  />
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <Button
                      disabled={!selected || guess.isPending}
                      onClick={() => selected && guess.mutate({ game: selected })}
                      className={cn(PRIMARY_BUTTON, "h-11 text-lg")}
                    >
                      {guess.isPending && <Loader2 className="animate-spin" />} Guess
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={guess.isPending}
                      onClick={() => guess.mutate({ game: null })}
                      className="h-11 font-display text-base font-semibold tracking-wide"
                    >
                      <SkipForward /> Skip
                    </Button>
                  </div>
                  <GuessHistory guesses={state.guesses} />
                </section>
              ) : (
                <>
                  {daily ? (
                    <ResultPanel
                      state={daily}
                      label="Today's game was"
                      lostTitle="Better luck tomorrow"
                      actions={
                        <>
                          <Button onClick={() => void share()} className={PRIMARY_BUTTON}>
                            <Share2 /> Share result
                          </Button>
                          {statsButton}
                        </>
                      }
                      footer={
                        <>
                          <div className="flex items-center justify-between rounded-md bg-surface/60 px-3 py-2.5">
                            <span className="text-sm text-muted-foreground">Next game in</span>
                            <Countdown className="text-2xl text-accent-foreground" />
                          </div>
                          <Link to="/endless" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                            <InfinityIcon className="size-4" aria-hidden="true" /> Keep playing in Endless mode
                          </Link>
                        </>
                      }
                    />
                  ) : (
                    <ResultPanel
                      key={endless?.roundId}
                      state={state}
                      label="The game was"
                      lostTitle="Out of guesses"
                      actions={
                        <>
                          {challengeId ? (
                            <Button asChild className={PRIMARY_BUTTON}>
                              <Link to="/endless">
                                <InfinityIcon /> Play Endless
                              </Link>
                            </Button>
                          ) : (
                            <Button onClick={() => nextRound.mutate()} disabled={nextRound.isPending} className={PRIMARY_BUTTON}>
                              {nextRound.isPending ? <Loader2 className="animate-spin" /> : <ArrowRight />} Next game
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            onClick={() => void share()}
                            className="font-display text-base font-semibold tracking-wide"
                          >
                            <Share2 /> Share game
                          </Button>
                        </>
                      }
                      footer={
                        <>
                          {endless?.challenger && (
                            <p className="rounded-md bg-surface/60 px-3 py-2.5 text-sm text-muted-foreground">
                              {endless.challenger.won
                                ? `The person who sent this solved it in ${endless.challenger.guesses} ${endless.challenger.guesses === 1 ? "guess" : "guesses"}.`
                                : "The person who sent this didn't get it."}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            Sharing copies your result and a link. Anyone who opens it plays this same game.
                          </p>
                        </>
                      }
                    />
                  )}
                  <section aria-label="Your guesses" className="space-y-3 rounded-lg border bg-card p-4 shadow-panel">
                    <GuessPips guesses={state.guesses} max={state.maxGuesses} />
                    <GuessHistory guesses={state.guesses} />
                  </section>
                </>
              )}
            </aside>

            <section aria-label="Reviews" className="space-y-3 lg:order-1">
              <div className="flex items-baseline justify-between">
                <h2 className="font-display text-xl font-bold uppercase tracking-widest text-accent-foreground">
                  {playing ? "Player reviews" : mode === "daily" ? "All of today's reviews" : "All of this game's reviews"}
                </h2>
                <span className="text-sm text-muted-foreground">
                  {state.reviews.length} of {state.totalReviews} revealed
                </span>
              </div>
              {[...state.reviews]
                .map((review, index) => ({ review, index }))
                .reverse()
                .map(({ review, index }) => (
                  <ReviewCard
                    key={`${endless?.roundId ?? ""}${review.id}`}
                    review={review}
                    index={index}
                    isNew={playing && index === state.reviews.length - 1 && index > 0}
                  />
                ))}
              {playing &&
                Array.from({ length: state.totalReviews - state.reviews.length }, (_, i) => (
                  <LockedReview key={i} index={state.reviews.length + i} />
                ))}
              <p className="pt-2 text-xs text-muted-foreground">
                Reviews are written by Steam users and shown as posted, with the game's title hidden. SteamGuess is a fan
                project and is not affiliated with Valve or Steam.
              </p>
            </section>
          </div>
        )}
      </main>

      <HowToPlay open={showHelp} onOpenChange={setShowHelp} />
      <Dialog open={showStats} onOpenChange={setShowStats}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-2xl tracking-wide">
              {mode === "daily" ? "Statistics" : "Endless statistics"}
            </DialogTitle>
            <DialogDescription>Your {mode === "daily" ? "daily" : "endless"} results on this device.</DialogDescription>
          </DialogHeader>
          {daily && (
            <StatsPanel stats={daily.stats} today={daily.date} highlight={daily.status === "won" ? daily.guesses.length : null} />
          )}
          {endless && <EndlessStatsPanel stats={endless.stats} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
