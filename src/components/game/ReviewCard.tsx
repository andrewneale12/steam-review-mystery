import { Lock, ThumbsDown, ThumbsUp } from "lucide-react";
import { formatHours } from "@/lib/daily";
import type { Review } from "@/lib/game-types";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function ReviewCard({ review, index, isNew }: { review: Review; index: number; isNew?: boolean }) {
  const Thumb = review.recommended ? ThumbsUp : ThumbsDown;
  return (
    <article
      aria-label={`Review ${index + 1}`}
      className={cn(
        "overflow-hidden rounded-lg border bg-card shadow-panel",
        isNew && "animate-in fade-in slide-in-from-top-3 duration-500 border-primary/60",
      )}
    >
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 bg-surface/70 px-3 py-2.5 sm:px-4">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-md",
            review.recommended ? "bg-primary/20 text-primary" : "bg-negative/20 text-negative",
          )}
        >
          <Thumb className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold leading-tight tracking-wide text-accent-foreground">
            {review.recommended ? "Recommended" : "Not Recommended"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {formatHours(review.playtimeTotalMinutes)} hrs on record
            {review.playtimeAtReviewMinutes > 0 && ` (${formatHours(review.playtimeAtReviewMinutes)} hrs at review time)`}
          </p>
        </div>
        <span className="shrink-0 rounded-sm bg-background/60 px-2 py-1 font-display text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Review {index + 1}
        </span>
      </header>
      <div className="px-3 py-3 sm:px-4 sm:py-4">
        <p className="mb-2 text-[11px] uppercase tracking-wider text-muted-foreground">
          Posted {review.postedAt > 0 ? dateFormat.format(new Date(review.postedAt * 1000)) : "on Steam"}
          {review.earlyAccess && " · Early Access review"}
          {review.receivedForFree && " · Product received for free"}
        </p>
        <p className="whitespace-pre-line break-words text-[15px] leading-relaxed text-foreground">{review.text}</p>
      </div>
      <footer className="border-t px-3 py-2 text-xs text-muted-foreground sm:px-4">
        {review.helpful.toLocaleString("en-US")} {review.helpful === 1 ? "person" : "people"} found this review helpful
        {review.funny > 0 && ` · ${review.funny.toLocaleString("en-US")} found it funny`}
      </footer>
    </article>
  );
}

export function LockedReview({ index }: { index: number }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed bg-card/40 px-4 py-3 text-sm text-muted-foreground">
      <Lock className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="font-display font-semibold tracking-wide text-foreground/80">Review {index + 1}</span> unlocks
        after another wrong guess
      </span>
    </div>
  );
}
