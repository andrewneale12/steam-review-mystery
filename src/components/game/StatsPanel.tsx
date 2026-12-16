import { activeStreak, winPercentage } from "@/lib/daily";
import type { EndlessStats, PlayerStats } from "@/lib/game-types";
import { cn } from "@/lib/utils";

export function StatsPanel({ stats, today, highlight }: { stats: PlayerStats; today: string; highlight?: number | null }) {
  const items = [
    { label: "Played", value: stats.played },
    { label: "Won", value: stats.won },
    { label: "Win %", value: winPercentage(stats) },
    { label: "Streak", value: activeStreak(stats, today) },
    { label: "Best streak", value: stats.maxStreak },
  ];
  const max = Math.max(1, ...stats.distribution);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-5 gap-1.5 text-center">
        {items.map((item) => (
          <div key={item.label} className="rounded-md bg-surface/60 px-1 py-2.5">
            <dd className="font-display text-2xl font-bold leading-none text-accent-foreground sm:text-3xl">{item.value}</dd>
            <dt className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:text-[11px]">{item.label}</dt>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Wins by guess
        </h3>
        <ul className="space-y-1.5">
          {stats.distribution.map((count, i) => (
            <li key={i} className="grid grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 text-sm">
              <span className="font-display font-semibold text-muted-foreground">{i + 1}</span>
              <span className="block h-6 rounded-sm bg-surface/50">
                <span
                  className={cn(
                    "flex h-6 min-w-7 items-center justify-end rounded-sm px-2 font-display text-sm font-bold",
                    highlight === i + 1 ? "bg-success text-success-foreground" : "bg-gradient-primary text-primary-foreground",
                    count === 0 && "bg-none bg-transparent text-muted-foreground",
                  )}
                  style={{ width: `${Math.max(8, (count / max) * 100)}%` }}
                >
                  {count}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function EndlessStatsPanel({ stats }: { stats: EndlessStats }) {
  const items = [
    { label: "Played", value: stats.played },
    { label: "Won", value: stats.won },
    { label: "Win %", value: winPercentage(stats) },
    { label: "Win streak", value: stats.currentStreak },
    { label: "Best streak", value: stats.maxStreak },
  ];
  return (
    <dl className="grid grid-cols-5 gap-1.5 text-center">
      {items.map((item) => (
        <div key={item.label} className="rounded-md bg-surface/60 px-1 py-2.5">
          <dd className="font-display text-2xl font-bold leading-none text-accent-foreground sm:text-3xl">{item.value}</dd>
          <dt className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:text-[11px]">{item.label}</dt>
        </div>
      ))}
    </dl>
  );
}
