import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { CANON_POLLSTERS } from "@lorsain/content/pollsters";
import { CANON_PARTIES } from "@lorsain/content/parties";
import { allCanonicalPartyPlatforms } from "@lorsain/content/party-platforms";
import { listVoterBlocConstituencyIds } from "@lorsain/content/voter-blocs";
import { mulberry32, nationalPartyClimateFromBlocs } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  issueSalience,
  parties,
  partyPlatformPositions,
  publishedPolls,
  worldState,
} from "../schema";
import { politicalCalendarActive } from "./monthly-political-ledger";

function clampShare(n: number) {
  return Math.max(0.005, Math.min(0.55, n));
}

function monthsBetween(a: string, b: string): number {
  // game dates are YYYY-MM-DD; approximate month distance
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  if (!ay || !am || !by || !bm) return 99;
  return Math.abs((ay - by) * 12 + (am - bm));
}

async function loadPersistentElectorateShares(
  db: Database,
  seed: number,
): Promise<Record<string, number>> {
  const [ws] = await db.select().from(worldState).limit(1);
  const gameDate = ws?.gameDate ?? "2028-01-01";
  const meta = (ws?.metadata ?? {}) as Record<string, unknown>;

  const partyRows = await db.select({ id: parties.id, canonId: parties.canonId }).from(parties);
  const platformsByCanon: Record<string, Record<string, number>> = allCanonicalPartyPlatforms();
  const uuidToCanon = Object.fromEntries(partyRows.map((p) => [p.id, p.canonId]));

  if (partyRows.length) {
    const rows = await db
      .select()
      .from(partyPlatformPositions)
      .where(inArray(partyPlatformPositions.partyId, partyRows.map((p) => p.id)));
    const byUuid = new Map<string, Record<string, number>>();
    for (const r of rows) {
      const cur = byUuid.get(r.partyId) ?? {};
      cur[r.issueId] = Number(r.position);
      byUuid.set(r.partyId, cur);
    }
    for (const [uuid, positions] of byUuid) {
      const canon = uuidToCanon[uuid];
      if (canon && Object.keys(positions).length) platformsByCanon[canon] = positions;
    }
  }

  const salienceRows = await db
    .select()
    .from(issueSalience)
    .where(
      and(
        eq(issueSalience.geographyLevel, "national"),
        eq(issueSalience.geographyId, "TER"),
        eq(issueSalience.gameDate, gameDate),
      ),
    );
  const nationalSalience = Object.fromEntries(
    salienceRows.map((r) => [r.issueId, Number(r.value)]),
  );

  // Stratified sample of constituencies for worker memory budget
  const sample = listVoterBlocConstituencyIds().filter((_, i) => i % 2 === 0);
  return nationalPartyClimateFromBlocs({
    partyPlatforms: platformsByCanon,
    climate: {
      nationalSalience,
      governmentPerformance:
        typeof meta.governmentPerformance === "number" ? meta.governmentPerformance : 0,
      partyEnv:
        meta.partyEnv && typeof meta.partyEnv === "object"
          ? (meta.partyEnv as Record<string, number>)
          : {},
      issueClimate:
        meta.issueClimate && typeof meta.issueClimate === "object"
          ? (meta.issueClimate as Record<string, number>)
          : {},
    },
    seed,
    constituencyIds: sample,
  });
}

function samplePoll(
  pollsterId: string,
  latent: Record<string, number>,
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
 * Idempotent per (pollster, gameDate). Worker / monthly ledger only — never page load.
 */
export async function ensureMonthlyPolls(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { published: 0 };
  if (!politicalCalendarActive(ws.metadata)) {
    return { published: 0, reason: "calendar_inactive" as const };
  }

  const national = CANON_POLLSTERS.filter((p) => p.scope === "national").slice(0, 4);
  const seed = Number(ws.tickIndex) * 10007 + ws.gameDate.length;
  const latent = await loadPersistentElectorateShares(db, seed);

  let published = 0;
  for (let i = 0; i < national.length; i++) {
    const p = national[i]!;
    // Exactly-once per pollster+gameDate
    const existing = await db
      .select({ id: publishedPolls.id })
      .from(publishedPolls)
      .where(and(eq(publishedPolls.pollsterId, p.id), eq(publishedPolls.gameDate, ws.gameDate)))
      .limit(1);
    if (existing[0]) continue;

    const drawn = samplePoll(p.id, latent, seed + i * 17);
    if (!drawn) continue;
    try {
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
    } catch (err) {
      // Only treat as success when a duplicate row is confirmed present
      const confirmed = await db
        .select({ id: publishedPolls.id })
        .from(publishedPolls)
        .where(and(eq(publishedPolls.pollsterId, p.id), eq(publishedPolls.gameDate, ws.gameDate)))
        .limit(1);
      if (confirmed[0]) continue;
      const code = (err as { code?: string })?.code;
      throw new Error(
        `poll_publish_failed:${p.id}:${ws.gameDate}:${code ?? "unknown"}`,
      );
    }
  }
  return { published, expected: national.length };
}

/** Read-only listing — does not generate polls. */
export async function listPublishedPolls(
  db: Database,
  opts: { limit?: number; pollsterId?: string } = {},
) {
  const limit = Math.min(opts.limit ?? 40, 100);
  const rows = opts.pollsterId
    ? await db
        .select()
        .from(publishedPolls)
        .where(eq(publishedPolls.pollsterId, opts.pollsterId))
        .orderBy(desc(publishedPolls.fieldworkEnd), desc(publishedPolls.createdAt))
        .limit(limit)
    : await db
        .select()
        .from(publishedPolls)
        .orderBy(desc(publishedPolls.fieldworkEnd), desc(publishedPolls.createdAt))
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
 * Recency uses actual fieldworkEnd dates, not array position alone.
 */
export async function pollingAverage(db: Database, windowMonths = 3) {
  const [ws] = await db.select().from(worldState).limit(1);
  const asOf = ws?.gameDate ?? "2099-12-01";
  const polls = await listPublishedPolls(db, { limit: 80 });
  if (polls.length === 0) return { average: {} as Record<string, number>, n: 0, methodology: "" };

  const byPollsterQuality = Object.fromEntries(CANON_POLLSTERS.map((p) => [p.id, p.quality]));
  const weighted: Record<string, number> = {};
  let wSum = 0;
  const recent = polls.filter((poll) => monthsBetween(asOf, poll.fieldworkEnd) <= windowMonths);

  for (const poll of recent) {
    const quality = byPollsterQuality[poll.pollsterId] ?? 0.7;
    const ageMonths = monthsBetween(asOf, poll.fieldworkEnd);
    const recency = 1 / (1 + ageMonths * 0.35);
    const w = poll.sampleSize * quality * recency;
    wSum += w;
    for (const [party, share] of Object.entries(poll.results)) {
      weighted[party] = (weighted[party] ?? 0) + share * w;
    }
  }
  const average: Record<string, number> = {};
  if (wSum > 0) {
    for (const [k, v] of Object.entries(weighted)) average[k] = Number((v / wSum).toFixed(4));
  }
  return {
    average,
    n: recent.length,
    methodology:
      "Weighted mean of recent national polls by sample size, pollster quality and fieldwork-date recency.",
  };
}

export async function countPollsSince(db: Database, gameDate: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(publishedPolls)
    .where(gte(publishedPolls.gameDate, gameDate));
  return Number(row?.n ?? 0);
}

/** Test/helper: latent national shares from the persistent electorate model. */
export async function latentNationalSharesForTest(db: Database, seed = 1) {
  return loadPersistentElectorateShares(db, seed);
}
