import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BarChart3,
  Check,
  CircleHelp,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  RefreshCw,
  Share2,
  SkipForward,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { usePlayerId } from "@/hooks/use-player-id";
import { activeStreak, buildShareText, formatCountdown, msUntilNextUtcDay, utcDateString } from "@/lib/daily";
import { getDailyState, submitGuess } from "@/lib/game.functions";
import type { DailyState, GameError, Guess, SearchResult, StateResult } from "@/lib/game-types";
import { cn } from "@/lib/utils";
import { GameSearch } from "./GameSearch";
import { Logo } from "./Logo";
import { LockedReview, ReviewCard } from "./ReviewCard";
import { StatsPanel } from "./StatsPanel";

const ERROR_TEXT: Record<GameError, { title: string; body: string }> = {
  steam_rate_limited: {
    title: "Steam is busy",
    body: "Steam is limiting requests right now. Today's reviews will load if you try again in a minute.",
  },
  steam_unavailable: {
    title: "Couldn't reach Steam",
    body: "Steam didn't answer, so today's reviews couldn't be loaded. Try again in a moment.",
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
              g && !g.correct && (g.skipped ? "bg-muted-foreground/60" : "bg-negative"),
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
            "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 rounded-md border px-3 py-2 text-sm",
            g.correct ? "border-success/50 bg-success/10 text-foreground" : "bg-background/40 text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded-full",
              g.correct ? "bg-success text-success-foreground" : g.skipped ? "bg-muted-foreground/30" : "bg-negative/25 text-negative",
            )}
          >
            {g.correct ? <Check className="size-3.5" /> : g.skipped ? <SkipForward className="size-3" /> : <X className="size-3.5" />}
          </span>
          <span className={cn("truncate", g.skipped && "italic")}>{g.name}</span>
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
    "The game's title is hidden inside reviews as █████.",
    "A new game arrives for everyone at midnight UTC. Win on consecutive days to build a streak.",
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

function ResultPanel({ state, onShare, onStats }: { state: DailyState; onShare: () => void; onStats: () => void }) {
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
            : "Better luck tomorrow"}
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
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Today's game was</p>
          <p className="font-display text-2xl font-bold leading-tight text-accent-foreground">{answer.name}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={onShare} className="bg-gradient-primary font-display text-base font-bold tracking-wide text-primary-foreground hover:opacity-90">
            <Share2 /> Share result
          </Button>
          <Button variant="secondary" onClick={onStats} className="font-display text-base font-semibold tracking-wide">
            <BarChart3 /> Statistics
          </Button>
        </div>
        <a
          href={answer.storeUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          View on Steam <ExternalLink className="size-3.5" />
        </a>
        <div className="flex items-center justify-between rounded-md bg-surface/60 px-3 py-2.5">
          <span className="text-sm text-muted-foreground">Next game in</span>
          <Countdown className="text-2xl text-accent-foreground" />
        </div>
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

export function Game() {
  const playerId = usePlayerId();
  const queryClient = useQueryClient();
  const loadState = useServerFn(getDailyState);
  const sendGuess = useServerFn(submitGuess);
  const now = useNow();
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [searchKey, setSearchKey] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const queryKey = useMemo(() => ["daily-state", playerId], [playerId]);

  const query = useQuery({
    queryKey,
    queryFn: () => loadState({ data: { playerId: playerId ?? "" } }),
    enabled: playerId !== null,
    staleTime: 30_000,
    retry: 1,
  });
  const result = query.data;
  const state = result?.ok ? result.state : null;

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

  // When the UTC day rolls over while the page is open, load the new game.
  const rolledFor = useRef<string | null>(null);
  const today = now ? utcDateString(now) : null;
  useEffect(() => {
    if (!state || !today || today === state.date || rolledFor.current === today) return;
    rolledFor.current = today;
    void queryClient.invalidateQueries({ queryKey });
  }, [state, today, queryClient, queryKey]);

  const guess = useMutation({
    mutationFn: (input: { game: SearchResult | null }) => {
      if (!playerId || !state) throw new Error("Game not loaded");
      return sendGuess({
        data: {
          playerId,
          date: state.date,
          appId: input.game?.appId ?? null,
          name: input.game?.name ?? "",
          skip: input.game === null,
        },
      });
    },
    onSuccess: (res: StateResult) => {
      if (res.ok) {
        queryClient.setQueryData(queryKey, res);
        setSelected(null);
        setSearchKey((k) => k + 1);
        return;
      }
      if (res.error === "day_changed") {
        toast.info("A new day has started — loading the new game.");
        void queryClient.invalidateQueries({ queryKey });
      } else {
        toast.error(ERROR_TEXT[res.error].title, { description: "Your guess wasn't counted. Try again in a moment." });
      }
    },
    onError: () => toast.error("That guess didn't go through", { description: "Check your connection and try again." }),
  });

  const guessedIds = useMemo(() => {
    const ids = new Set<number>();
    for (const g of state?.guesses ?? []) if (g.appId !== null) ids.add(g.appId);
    return ids;
  }, [state]);

  async function share() {
    if (!state) return;
    const text = buildShareText({
      dayNumber: state.dayNumber,
      guesses: state.guesses,
      status: state.status,
      streak: activeStreak(state.stats, state.date),
      url: window.location.origin,
    });
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("Result copied", { description: "Paste it anywhere to share." });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Couldn't copy the result", { description: text });
    }
  }

  const playing = state?.status === "playing";
  const streak = state ? activeStreak(state.stats, state.date) : 0;
  const guessesLeft = state ? state.maxGuesses - state.guesses.length : 0;
  const error: GameError | "unknown" | null = query.isError ? "unknown" : result && !result.ok ? result.error : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-col items-center pt-5 sm:pt-8">
        <div className="flex w-full items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card/70 px-3 py-1.5 text-sm" title="Daily streak">
            <Flame className={cn("size-4", streak > 0 ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
            <span className="font-display font-bold text-accent-foreground">{streak}</span>
            <span className="text-muted-foreground">day streak</span>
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
          Name today's mystery Steam game from real player reviews.
        </p>
        <div className="mt-5 inline-flex items-center gap-3 rounded-full border bg-card/70 px-4 py-2">
          <Clock className="size-4 text-primary" aria-hidden="true" />
          <span className="text-sm text-muted-foreground">
            {state ? `Daily #${state.dayNumber}` : "Daily challenge"} · next game in
          </span>
          <Countdown className="text-lg text-accent-foreground" />
        </div>
      </header>

      <main className="mt-8">
        {error ? (
          <div role="alert" className="mx-auto max-w-md rounded-lg border bg-card p-6 text-center shadow-panel">
            <h2 className="font-display text-2xl font-bold tracking-wide text-accent-foreground">
              {error === "unknown" ? "Something went wrong" : ERROR_TEXT[error].title}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {error === "unknown" ? "Today's game couldn't be loaded. Check your connection and try again." : ERROR_TEXT[error].body}
            </p>
            <Button className="mt-4" onClick={() => void query.refetch()} disabled={query.isFetching}>
              {query.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />} Try again
            </Button>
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
                      className="h-11 bg-gradient-primary font-display text-lg font-bold tracking-wide text-primary-foreground hover:opacity-90"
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
                  <ResultPanel state={state} onShare={() => void share()} onStats={() => setShowStats(true)} />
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
                  {playing ? "Player reviews" : "All of today's reviews"}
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
                    key={review.id}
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
            <DialogTitle className="font-display text-2xl tracking-wide">Statistics</DialogTitle>
            <DialogDescription>Your results on this device.</DialogDescription>
          </DialogHeader>
          {state && (
            <StatsPanel
              stats={state.stats}
              today={state.date}
              highlight={state.status === "won" ? state.guesses.length : null}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
