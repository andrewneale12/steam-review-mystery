import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { searchGames } from "@/lib/game.functions";
import type { SearchResult } from "@/lib/game-types";
import { cn } from "@/lib/utils";

type Props = {
  selected: SearchResult | null;
  onSelect: (game: SearchResult | null) => void;
  /** Called when Enter is pressed with a game already selected. */
  onSubmit?: () => void;
  disabledIds?: ReadonlySet<number>;
  disabledLabel?: string;
  disabled?: boolean;
  placeholder?: string;
};

/** Live autocomplete over the Steam store, through the app's server. */
export function GameSearch({
  selected,
  onSelect,
  onSubmit,
  disabledIds,
  disabledLabel = "Already guessed",
  disabled,
  placeholder = "Search any Steam game…",
}: Props) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const search = useServerFn(searchGames);

  // Wait for a pause in typing before asking Steam.
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(text.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!selected) return;
    setText(selected.name);
    setOpen(false);
  }, [selected]);

  const enabled = term.length >= 2 && !selected;
  const query = useQuery({
    queryKey: ["steam-search", term.toLowerCase()],
    queryFn: () => search({ data: { term } }),
    enabled,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
    retry: 1,
  });
  const results = enabled ? (query.data?.results ?? []) : [];
  const steamError = query.isError ? "steam_unavailable" : enabled ? (query.data?.error ?? null) : null;
  const typed = text.trim();
  const waiting = !selected && typed.length >= 2 && (term !== typed || query.isFetching);

  useEffect(() => setActive(0), [term]);

  function choose(game: SearchResult) {
    if (disabledIds?.has(game.appId)) return;
    onSelect(game);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length === 0) return;
      setOpen(true);
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selected) onSubmit?.();
      else {
        const game = results[active];
        if (open && game) choose(game);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const showPanel = open && !selected && text.trim().length >= 2;

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Search Steam games"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            if (selected) onSelect(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          className={cn(
            "h-12 w-full rounded-md border border-input bg-background/70 pl-10 pr-10 text-base text-foreground outline-hidden transition-shadow placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
            selected && "border-primary/70",
          )}
        />
        <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
          {waiting ? (
            <Loader2 className="mr-1.5 size-4 animate-spin text-muted-foreground" aria-label="Searching Steam" />
          ) : text ? (
            <button
              type="button"
              aria-label="Clear search"
              className="rounded-sm p-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setText("");
                onSelect(null);
                inputRef.current?.focus();
              }}
            >
              <X className="size-4" />
            </button>
          ) : null}
        </span>
      </div>

      {showPanel && (
        <div
          id={listId}
          role="listbox"
          aria-label="Steam games"
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-md border bg-popover p-1 shadow-panel"
        >
          {steamError ? (
            <div className="px-3 py-3 text-sm" role="alert">
              <p className="text-foreground">
                {steamError === "steam_rate_limited"
                  ? "Steam is limiting searches right now. Give it a few seconds."
                  : "Steam search didn't respond."}
              </p>
              <button
                type="button"
                className="mt-1 font-medium text-primary hover:underline"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void query.refetch()}
              >
                Try again
              </button>
            </div>
          ) : results.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              {waiting ? "Searching Steam…" : `No Steam games match “${text.trim()}”.`}
            </p>
          ) : (
            results.map((game, i) => {
              const used = disabledIds?.has(game.appId) === true;
              return (
                <button
                  key={game.appId}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={used}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(game)}
                  className={cn(
                    "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-sm px-2 py-1.5 text-left text-sm",
                    i === active && "bg-accent text-accent-foreground",
                    used && "cursor-not-allowed opacity-45",
                  )}
                >
                  {game.image ? (
                    <img src={game.image} alt="" width={92} height={35} loading="lazy" className="h-[35px] w-[92px] shrink-0 rounded-xs bg-muted object-cover" />
                  ) : (
                    <span className="h-[35px] w-[92px] shrink-0 rounded-xs bg-muted" />
                  )}
                  <span className="truncate font-medium">{game.name}</span>
                  {used && <span className="shrink-0 text-xs text-muted-foreground">{disabledLabel}</span>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
