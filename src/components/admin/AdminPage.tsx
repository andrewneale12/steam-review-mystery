import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowLeft, CalendarPlus, Eye, EyeOff, Loader2, LogOut, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GameSearch } from "@/components/game/GameSearch";
import { Logo } from "@/components/game/Logo";
import { ReviewCard } from "@/components/game/ReviewCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import {
  claimAdminAccess,
  getAdminOverview,
  previewAdminGame,
  savePoolGameFn,
  scheduleAdminGame,
  setPoolGameActiveFn,
  unscheduleAdminGame,
} from "@/lib/admin.functions";
import type { AdminDay } from "@/lib/admin-types";
import { MIN_REVIEWS, REPEAT_WINDOW_DAYS, type SearchResult } from "@/lib/game-types";

const longDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const formatDate = (date: string) => longDate.format(new Date(`${date}T00:00:00Z`));
const OVERVIEW_KEY = ["admin-overview"];

function ScheduleDialog({ day, onClose }: { day: AdminDay | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const preview = useServerFn(previewAdminGame);
  const schedule = useServerFn(scheduleAdminGame);
  const [game, setGame] = useState<SearchResult | null>(null);

  const previewQuery = useQuery({
    queryKey: ["admin-preview", game?.appId, day?.date],
    queryFn: () => preview({ data: { appId: game?.appId ?? 0, name: game?.name ?? "", date: day?.date ?? "" } }),
    enabled: game !== null && day !== null,
    staleTime: 60_000,
    retry: false,
  });
  const publish = useMutation({
    mutationFn: () => schedule({ data: { appId: game?.appId ?? 0, name: game?.name ?? "", date: day?.date ?? "" } }),
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error("Not published", { description: res.message });
        return;
      }
      toast.success(`${game?.name} is set for ${day ? formatDate(day.date) : ""}`);
      void queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      close();
    },
    onError: () => toast.error("Publishing failed. Try again."),
  });

  function close() {
    setGame(null);
    onClose();
  }

  const data = previewQuery.data;
  const reviews = data?.ok ? data.reviews : [];
  const blocked = data?.ok ? data.conflictDate !== null || reviews.length < MIN_REVIEWS : true;

  return (
    <Dialog open={day !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl tracking-wide">
            Choose the game for {day ? formatDate(day.date) : ""}
          </DialogTitle>
          <DialogDescription>
            Search Steam, check the reviews players will see, then publish. Reviews are saved when you publish.
          </DialogDescription>
        </DialogHeader>
        <GameSearch selected={game} onSelect={setGame} placeholder="Search Steam for a game…" />
        {game && (
          <div className="space-y-3">
            {previewQuery.isPending ? (
              <div className="space-y-3" aria-busy="true">
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
              </div>
            ) : previewQuery.isError || !data?.ok ? (
              <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
                {data && !data.ok ? data.message : "The preview couldn't be loaded."}
                <Button variant="link" className="h-auto px-2 py-0" onClick={() => void previewQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : (
              <>
                {data.conflictDate && (
                  <p role="alert" className="flex items-start gap-2 rounded-md border border-negative/50 bg-negative/10 p-3 text-sm">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-negative" />
                    {game.name} is the game on {formatDate(data.conflictDate)}. Games can't repeat within {REPEAT_WINDOW_DAYS} days.
                  </p>
                )}
                {reviews.length < MIN_REVIEWS && (
                  <p role="alert" className="flex items-start gap-2 rounded-md border border-negative/50 bg-negative/10 p-3 text-sm">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-negative" />
                    Only {reviews.length} readable English reviews were found; a daily game needs at least {MIN_REVIEWS}.
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  Players see these in order, one more after each wrong guess. The title is already hidden.
                </p>
                {reviews.map((review, i) => (
                  <ReviewCard key={review.id} review={review} index={i} />
                ))}
              </>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button disabled={!game || blocked || publish.isPending} onClick={() => publish.mutate()}>
            {publish.isPending && <Loader2 className="animate-spin" />} Publish game
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DayRow({ day, isToday, onChoose }: { day: AdminDay; isToday: boolean; onChoose?: () => void }) {
  const queryClient = useQueryClient();
  const unschedule = useServerFn(unscheduleAdminGame);
  const [revealed, setRevealed] = useState(!isToday);
  const remove = useMutation({
    mutationFn: () => unschedule({ data: { date: day.date } }),
    onSuccess: (res) => {
      if (!res.ok) toast.error(res.message);
      else void queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
    },
    onError: () => toast.error("Couldn't remove the game. Try again."),
  });
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border bg-card px-3 py-2.5 sm:px-4">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">
          {formatDate(day.date)} · #{day.dayNumber}
          {isToday && <span className="ml-2 font-semibold text-primary">Live today</span>}
        </p>
        {day.game ? (
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium text-accent-foreground">{revealed ? day.game.name : "Hidden — today's answer"}</span>
            <Badge variant={day.game.source === "admin" ? "default" : "secondary"} className="shrink-0">
              {day.game.source === "admin" ? "Chosen" : "Automatic"}
            </Badge>
          </div>
        ) : (
          <p className="truncate text-sm text-muted-foreground">
            {isToday ? "Picked when the first player arrives" : "Automatic pick from the pool on the day"}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-1.5">
        {isToday && day.game && (
          <Button variant="ghost" size="sm" onClick={() => setRevealed((v) => !v)}>
            {revealed ? <EyeOff /> : <Eye />} {revealed ? "Hide" : "Reveal"}
          </Button>
        )}
        {onChoose && (
          <Button variant="secondary" size="sm" onClick={onChoose}>
            <CalendarPlus /> {day.game ? "Change" : "Choose"}
          </Button>
        )}
        {onChoose && day.game && (
          <Button variant="ghost" size="sm" aria-label={`Remove game for ${formatDate(day.date)}`} disabled={remove.isPending} onClick={() => remove.mutate()}>
            <Trash2 />
          </Button>
        )}
      </div>
    </li>
  );
}

function PoolTab({ pool }: { pool: { appId: number; name: string; tier: string; active: boolean; lastUsed: string | null }[] }) {
  const queryClient = useQueryClient();
  const save = useServerFn(savePoolGameFn);
  const setActive = useServerFn(setPoolGameActiveFn);
  const [filter, setFilter] = useState("");
  const [game, setGame] = useState<SearchResult | null>(null);
  const [tier, setTier] = useState<"popular" | "hidden">("popular");
  const [searchKey, setSearchKey] = useState(0);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });

  const add = useMutation({
    mutationFn: () => save({ data: { appId: game?.appId ?? 0, name: game?.name ?? "", tier } }),
    onSuccess: () => {
      toast.success(`${game?.name} added to the pool`);
      setGame(null);
      setSearchKey((k) => k + 1);
      refresh();
    },
    onError: () => toast.error("Couldn't add the game. Try again."),
  });
  const toggle = useMutation({
    mutationFn: (input: { appId: number; active: boolean }) => setActive({ data: input }),
    onSuccess: refresh,
    onError: () => toast.error("Couldn't update the game. Try again."),
  });

  const shown = pool.filter((g) => g.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const inPool = new Set(pool.map((g) => g.appId));
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-md border bg-card p-4">
        <h3 className="font-display text-lg font-bold tracking-wide text-accent-foreground">Add a game to the pool</h3>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
          <GameSearch key={searchKey} selected={game} onSelect={setGame} disabledIds={inPool} disabledLabel="In pool" />
          <Select value={tier} onValueChange={(v) => setTier(v === "hidden" ? "hidden" : "popular")}>
            <SelectTrigger className="h-12" aria-label="Kind of game">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="popular">Popular</SelectItem>
              <SelectItem value="hidden">Lesser-known</SelectItem>
            </SelectContent>
          </Select>
          <Button className="h-12" disabled={!game || add.isPending} onClick={() => add.mutate()}>
            {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />} Add
          </Button>
        </div>
      </section>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter the pool…" aria-label="Filter the pool" />
        <span className="text-sm text-muted-foreground">
          {pool.filter((g) => g.active).length} of {pool.length} in rotation
        </span>
      </div>
      <ul className="space-y-1.5">
        {shown.map((g) => (
          <li key={g.appId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border bg-card px-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-medium text-accent-foreground">{g.name}</p>
              <p className="text-xs text-muted-foreground">
                {g.tier === "hidden" ? "Lesser-known" : "Popular"} · {g.lastUsed ? `last used ${formatDate(g.lastUsed)}` : "never used"}
              </p>
            </div>
            <Switch
              checked={g.active}
              disabled={toggle.isPending}
              aria-label={`${g.name} in rotation`}
              onCheckedChange={(active) => toggle.mutate({ appId: g.appId, active })}
            />
          </li>
        ))}
        {shown.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No games match that filter.</li>}
      </ul>
    </div>
  );
}

export function AdminPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const claim = useServerFn(claimAdminAccess);
  const loadOverview = useServerFn(getAdminOverview);
  const [choosing, setChoosing] = useState<AdminDay | null>(null);

  const access = useQuery({ queryKey: ["admin-access"], queryFn: () => claim(), retry: false, staleTime: 5 * 60_000 });
  const overview = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: () => loadOverview(),
    enabled: access.data?.isAdmin === true,
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 sm:px-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Logo size="sm" />
          <Badge variant="secondary" className="shrink-0">Admin</Badge>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/">
              <ArrowLeft /> <span className="hidden sm:inline">Game</span>
            </Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            <LogOut /> Sign out
          </Button>
        </div>
      </header>

      <main className="mt-8">
        {access.isPending ? (
          <Skeleton className="h-64 w-full" />
        ) : access.isError ? (
          <div role="alert" className="rounded-lg border bg-card p-6 text-center">
            <p>Your access couldn't be checked.</p>
            <Button className="mt-3" onClick={() => void access.refetch()}>Try again</Button>
          </div>
        ) : !access.data.isAdmin ? (
          <div className="rounded-lg border bg-card p-6 text-center">
            <h1 className="font-display text-2xl font-bold text-accent-foreground">No admin access</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {access.data.email ?? "This account"} isn't an admin of SteamGuess. Sign out and use the admin account.
            </p>
          </div>
        ) : overview.isPending ? (
          <Skeleton className="h-96 w-full" />
        ) : overview.isError ? (
          <div role="alert" className="rounded-lg border bg-card p-6 text-center">
            <p>The schedule couldn't be loaded.</p>
            <Button className="mt-3" onClick={() => void overview.refetch()}>Try again</Button>
          </div>
        ) : (
          <>
            <h1 className="font-display text-3xl font-bold tracking-wide text-accent-foreground">Daily games</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Days are UTC. Days you don't fill get an automatic pick from the pool that wasn't used in the last {REPEAT_WINDOW_DAYS} days.
            </p>
            <Tabs defaultValue="schedule" className="mt-5">
              <TabsList>
                <TabsTrigger value="schedule">Schedule</TabsTrigger>
                <TabsTrigger value="pool">Game pool</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
              <TabsContent value="schedule">
                <ul className="mt-3 space-y-1.5">
                  {overview.data.upcoming.map((day) => {
                    const isToday = day.date === overview.data.today;
                    return isToday ? (
                      <DayRow key={day.date} day={day} isToday />
                    ) : (
                      <DayRow key={day.date} day={day} isToday={false} onChoose={() => setChoosing(day)} />
                    );
                  })}
                </ul>
              </TabsContent>
              <TabsContent value="pool" className="mt-3">
                <PoolTab pool={overview.data.pool} />
              </TabsContent>
              <TabsContent value="history">
                <ul className="mt-3 space-y-1.5">
                  {overview.data.past.map((day) => (
                    <DayRow key={day.date} day={day} isToday={false} />
                  ))}
                  {overview.data.past.length === 0 && (
                    <li className="py-8 text-center text-sm text-muted-foreground">No past games yet.</li>
                  )}
                </ul>
              </TabsContent>
            </Tabs>
          </>
        )}
      </main>
      <ScheduleDialog day={choosing} onClose={() => setChoosing(null)} />
    </div>
  );
}
