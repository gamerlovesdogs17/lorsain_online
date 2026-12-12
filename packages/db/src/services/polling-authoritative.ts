import { desc, eq, gte, sql } from "drizzle-orm";
import { CANON_POLLSTERS } from "@lorsain/content/pollsters";
import { CANON_PARTIES } from "@lorsain/content/parties";
import { mulberry32 } from "@lorsain/sim-core";
import type { Database } from "../index";
import { publishedPolls, worldState } from "../schema";

function clampShare(n: number) {
  return Math.max(0.005, Math.min(0.55, n));
}

/** Approximate national party climate from seat share + light noise (hidden exacts never published). */
function latentNationalShares(seed: number): Record<string, number> {
  const rnd = mulberry32(seed >>> 0);
  const raw: Record<string, number> = {};
  let sum = 0;
  for (const p of CANON_PARTIES) {
    const base = Math.max(0.02, p.assembly_seats / 420);
    const v = base * (0.85 + rnd() * 0.3);
    raw[p.id] = v;
    sum += v;
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = v / (sum || 1);
  return out;
}

function samplePoll(
  pollsterId: string,
  gameDate: string,
  seed: number,
): {
  pollsterName: string;
  method: string;
  sampleSize: number;
  results: Record<string, number>;
  undecidedPct: number;
} | null {
  const pollster = CANON_POLLSTERS.find((p) => p.id === pollsterId);
  if (!pollster) return null;
  const rnd = mulberry32((seed ^ pollsterId.length * 9973) >>> 0);
  const latent = latentNationalShares(seed);
  const sampleSize =
    pollster.sampleSizeMin +
    Math.floor(rnd() * Math.max(1, pollster.sampleSizeMax - pollster.sampleSizeMin));
  const moe = 1.2 / Math.sqrt(sampleSize);
  const results: Record<string, number> = {};
  let sum = 0;
  for (const p of CANON_PARTIES) {
    const house = pollster.houseEffectsByParty[p.id] ?? 0;
    const noise = (rnd() - 0.5) * 2 * moe;
    const v = clampShare((latent[p.id] ?? 0.05) + house + noise);
    results[p.short] = v;
    sum += v;
  }
  const undecided = 0.04 + rnd() * 0.08;
  const scale = (1 - undecided) / (sum || 1);
  for (const k of Object.keys(results)) results[k] = Number(((results[k] ?? 0) * scale).toFixed(4));
  return {
    pollsterName: pollster.name,
    method: pollster.method,
    sampleSize,
    results,
    undecidedPct: Number(undecided.toFixed(4)),
  };
}

/**
 * Publish at most a few national polls for the current game month.
 * Idempotent per (pollster, gameDate). Never called from page refresh alone —
 * worker or explicit ensureMonthlyPolls.
 */
export async function ensureMonthlyPolls(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { published: 0 };
  const meta = (ws.metadata ?? {}) as Record<string, unknown>;
  if (meta.paused === true) return { published: 0 };

  const existing = await db
    .select({ id: publishedPolls.id })
    .from(publishedPolls)
    .where(eq(publishedPolls.gameDate, ws.gameDate))
    .limit(1);
  if (existing[0]) return { published: 0 };

  const national = CANON_POLLSTERS.filter((p) => p.scope === "national").slice(0, 4);
  const seed = Number(ws.tickIndex) * 10007 + ws.gameDate.length;
  let published = 0;
  for (let i = 0; i < national.length; i++) {
    const p = national[i]!;
    const drawn = samplePoll(p.id, ws.gameDate, seed + i * 17);
    if (!drawn) continue;
    await db.insert(publishedPolls).values({
      pollsterId: p.id,
      pollsterName: drawn.pollsterName,
      scope: "national",
      geographyId: "TER",
      fieldworkStart: ws.gameDate,
      fieldworkEnd: ws.gameDate,
      sampleSize: drawn.sampleSize,
      method: drawn.method,
      results: drawn.results,
      undecidedPct: String(drawn.undecidedPct),
      gameDate: ws.gameDate,
    });
    published += 1;
  }
  return { published };
}

export async function listPublishedPolls(
  db: Database,
  opts: { limit?: number; pollsterId?: string } = {},
) {
  await ensureMonthlyPolls(db);
  const limit = Math.min(opts.limit ?? 40, 100);
  const rows = opts.pollsterId
    ? await db
        .select()
        .from(publishedPolls)
        .where(eq(publishedPolls.pollsterId, opts.pollsterId))
        .orderBy(desc(publishedPolls.gameDate), desc(publishedPolls.createdAt))
        .limit(limit)
    : await db
        .select()
        .from(publishedPolls)
        .orderBy(desc(publishedPolls.gameDate), desc(publishedPolls.createdAt))
        .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    pollsterId: r.pollsterId,
    pollsterName: r.pollsterName,
    scope: r.scope,
    geographyId: r.geographyId,
    fieldworkStart: r.fieldworkStart,
    fieldworkEnd: r.fieldworkEnd,
    sampleSize: r.sampleSize,
    method: r.method,
    results: r.results as Record<string, number>,
    undecidedPct: Number(r.undecidedPct),
    gameDate: r.gameDate,
  }));
}

/**
 * Average of polls in the last `windowMonths` game months.
 * Weight ∝ sampleSize * quality * recency decay.
 */
export async function pollingAverage(db: Database, windowMonths = 3) {
  const polls = await listPublishedPolls(db, { limit: 60 });
  if (polls.length === 0) return { average: {} as Record<string, number>, n: 0, methodology: "" };

  const byPollsterQuality = Object.fromEntries(CANON_POLLSTERS.map((p) => [p.id, p.quality]));
  const weighted: Record<string, number> = {};
  let wSum = 0;
  const recent = polls.slice(0, Math.max(8, windowMonths * 4));
  recent.forEach((poll, idx) => {
    const quality = byPollsterQuality[poll.pollsterId] ?? 0.7;
    const recency = 1 / (1 + idx * 0.15);
    const w = poll.sampleSize * quality * recency;
    wSum += w;
    for (const [party, share] of Object.entries(poll.results)) {
      weighted[party] = (weighted[party] ?? 0) + share * w;
    }
  });
  const average: Record<string, number> = {};
  if (wSum > 0) {
    for (const [k, v] of Object.entries(weighted)) average[k] = Number((v / wSum).toFixed(4));
  }
  return {
    average,
    n: recent.length,
    methodology:
      "Weighted mean of recent national polls by sample size, pollster quality and recency decay.",
  };
}

export async function countPollsSince(db: Database, gameDate: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(publishedPolls)
    .where(gte(publishedPolls.gameDate, gameDate));
  return Number(row?.n ?? 0);
}
