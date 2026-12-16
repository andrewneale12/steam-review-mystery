import type { Review } from "./game-types";

export type AdminDay = {
  date: string;
  dayNumber: number;
  game: { appId: number; name: string; source: string } | null;
};
export type PoolGame = { appId: number; name: string; tier: string; active: boolean; lastUsed: string | null };
export type AdminOverview = { today: string; upcoming: AdminDay[]; past: AdminDay[]; pool: PoolGame[] };
export type AdminResult = { ok: true } | { ok: false; message: string };
export type PreviewResult =
  | { ok: true; reviews: Review[]; conflictDate: string | null }
  | { ok: false; message: string };

