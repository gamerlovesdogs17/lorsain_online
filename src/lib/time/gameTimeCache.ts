import type { Db } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";

export type GameTimePayload = {
  currentTurn: number;
  currentYear: number;
  isActive: boolean;
  iteration: GameState["iteration"] | null;
};

export const GAME_TIME_CACHE_TTL_MS = 5_000;

const gameTimeCache = new WeakMap<Db, { value: GameTimePayload; expiresAt: number }>();

export function readGameTimeCache(db: Db, now: number): GameTimePayload | null {
  const cached = gameTimeCache.get(db);
  return cached && cached.expiresAt > now ? cached.value : null;
}

export function writeGameTimeCache(db: Db, value: GameTimePayload, now: number): void {
  gameTimeCache.set(db, { value, expiresAt: now + GAME_TIME_CACHE_TTL_MS });
}

export function clearGameTimeCache(db?: Db): void {
  if (db) gameTimeCache.delete(db);
}
