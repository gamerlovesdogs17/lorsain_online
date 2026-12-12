import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  ideologyFromIssuePositions,
  supportFromVoterBlocs,
  type BlocCandidate,
  type ElectorateClimate,
  type ElectorateState,
} from "@lorsain/sim-core";
import { listVoterBlocConstituencyIds as listConstituencies } from "@lorsain/content/voter-blocs";
import { allCanonicalPartyPlatforms } from "@lorsain/content/party-platforms";
import type { Database } from "../index";
import {
  assemblySeats,
  campaignActionLog,
  candidacies,
  electionElectorates,
  elections,
  issueSalience,
  parties,
  partyPlatformPositions,
  politicalEndorsements,
  politicianPolicyPositions,
  politicians,
  worldState,
} from "../schema";

async function loadSalience(db: Database, gameDate: string): Promise<Record<string, number>> {
  const rows = await db
    .select()
    .from(issueSalience)
    .where(
      and(
        eq(issueSalience.geographyLevel, "national"),
        eq(issueSalience.geographyId, "TER"),
        eq(issueSalience.gameDate, gameDate),
      ),
    );
  if (rows.length) return Object.fromEntries(rows.map((r) => [r.issueId, Number(r.value)]));
  // Fallback mild salience so issue-position fit still engages
  return {
    ISS_LABOR: 0.55,
    ISS_WELFARE: 0.52,
    ISS_HOUSING: 0.5,
    ISS_CLIMATE: 0.45,
    ISS_IMMIGRATION: 0.48,
    ISS_POLICING: 0.46,
  };
}

async function loadPlatformsByUuid(
  db: Database,
  partyUuids: string[],
): Promise<Map<string, Record<string, number>>> {
  const map = new Map<string, Record<string, number>>();
  if (!partyUuids.length) return map;
  const rows = await db
    .select()
    .from(partyPlatformPositions)
    .where(inArray(partyPlatformPositions.partyId, partyUuids));
  for (const r of rows) {
    const cur = map.get(r.partyId) ?? {};
    cur[r.issueId] = Number(r.position);
    map.set(r.partyId, cur);
  }
  return map;
}

function climateFromWorld(meta: Record<string, unknown>, salience: Record<string, number>): ElectorateClimate {
  return {
    nationalSalience: salience,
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
  };
}

/**
 * Rebuild hidden electorate support with full political inputs.
 * Used for Assembly constituency races and national/presidential fields.
 */
export async function rebuildElectionElectorate(db: Database, electionId: string) {
  const [election] = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
  if (!election) return { ok: false as const, error: "missing_election" };

  const [elec] = await db
    .select()
    .from(electionElectorates)
    .where(eq(electionElectorates.electionId, electionId))
    .limit(1);
  if (!elec) return { ok: false as const, error: "missing_electorate" };

  const constituencyId = elec.constituencyId ?? election.constituencyId;
  const [ws] = await db.select().from(worldState).limit(1);
  const gameDate = ws?.gameDate ?? "2028-01-01";
  const seed = (elec.hiddenState as ElectorateState)?.seed ?? election.simSeed ?? 1;
  const meta = (ws?.metadata ?? {}) as Record<string, unknown>;

  const fieldRows = await db
    .select({
      politicianId: candidacies.politicianId,
      partyId: candidacies.partyId,
    })
    .from(candidacies)
    .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));

  if (fieldRows.length === 0) {
    await db
      .update(electionElectorates)
      .set({
        hiddenState: { support: {}, salience: 0.55, seed, model: "empty" },
        updatedAt: new Date(),
      })
      .where(eq(electionElectorates.electionId, electionId));
    return { ok: true as const, model: "empty" as const };
  }

  const partyIds = fieldRows.map((r) => r.partyId).filter((id): id is string => Boolean(id));
  const partyRows = partyIds.length
    ? await db.select().from(parties).where(inArray(parties.id, partyIds))
    : [];
  const canonByUuid = Object.fromEntries(partyRows.map((p) => [p.id, p.canonId]));
  const platforms = await loadPlatformsByUuid(db, partyIds);
  const canonDefaults = allCanonicalPartyPlatforms();

  const polIds = fieldRows.map((r) => r.politicianId);
  const positions = await db
    .select()
    .from(politicianPolicyPositions)
    .where(inArray(politicianPolicyPositions.politicianId, polIds));
  const posByPol = new Map<string, Record<string, number>>();
  for (const p of positions) {
    const cur = posByPol.get(p.politicianId) ?? {};
    cur[p.issueId] = Number(p.position);
    posByPol.set(p.politicianId, cur);
  }

  const endorsements = await db
    .select({ toId: politicalEndorsements.toPoliticianId })
    .from(politicalEndorsements)
    .where(
      and(
        inArray(politicalEndorsements.toPoliticianId, polIds),
        isNull(politicalEndorsements.withdrawnAt),
      ),
    );
  const endoCount = new Map<string, number>();
  for (const e of endorsements) {
    endoCount.set(e.toId, (endoCount.get(e.toId) ?? 0) + 1);
  }

  const campaignCounts = await db
    .select({
      politicianId: campaignActionLog.politicianId,
      n: sql<number>`count(*)::int`,
    })
    .from(campaignActionLog)
    .where(eq(campaignActionLog.electionId, electionId))
    .groupBy(campaignActionLog.politicianId);
  const campByPol = Object.fromEntries(campaignCounts.map((c) => [c.politicianId, Number(c.n)]));

  const seats = await db
    .select({ politicianId: assemblySeats.politicianId })
    .from(assemblySeats)
    .where(and(inArray(assemblySeats.politicianId, polIds), isNull(assemblySeats.vacatedAt)));
  const incumbents = new Set(seats.map((s) => s.politicianId).filter(Boolean) as string[]);

  const salience = await loadSalience(db, gameDate);
  const climate = climateFromWorld(meta, salience);

  const candidates: BlocCandidate[] = fieldRows.map((r) => {
    const positionsMap = posByPol.get(r.politicianId) ?? {};
    const canonId = r.partyId ? (canonByUuid[r.partyId] ?? null) : null;
    let platform = r.partyId ? platforms.get(r.partyId) : undefined;
    if ((!platform || Object.keys(platform).length === 0) && canonId) {
      platform = canonDefaults[canonId];
    }
    const sourcePositions = Object.keys(positionsMap).length ? positionsMap : platform;
    return {
      id: r.politicianId,
      partyId: canonId,
      positions: sourcePositions,
      partyPlatform: platform,
      ideology: ideologyFromIssuePositions(sourcePositions),
      endorsementBoost: Math.min(3, endoCount.get(r.politicianId) ?? 0) / 3,
      campaignBoost: Math.min(1, (campByPol[r.politicianId] ?? 0) / 8),
      incumbent: incumbents.has(r.politicianId),
    };
  });

  let support: Record<string, number>;
  let model: string;

  if (constituencyId) {
    const bloc = supportFromVoterBlocs({
      constituencyId,
      candidates,
      climate,
      seed,
    });
    support = bloc ?? Object.fromEntries(candidates.map((c) => [c.id, 1 / candidates.length]));
    model = "voter_blocs";
  } else {
    // Presidential / national: aggregate across a stratified constituency sample
    const sample = listConstituencies().filter((_, i) => i % 3 === 0);
    const acc: Record<string, number> = {};
    for (const c of candidates) acc[c.id] = 0;
    let weight = 0;
    for (const cid of sample) {
      const shares = supportFromVoterBlocs({
        constituencyId: cid,
        candidates,
        climate,
        seed,
      });
      if (!shares) continue;
      for (const c of candidates) acc[c.id] = (acc[c.id] ?? 0) + (shares[c.id] ?? 0);
      weight += 1;
    }
    if (weight <= 0) {
      support = Object.fromEntries(candidates.map((c) => [c.id, 1 / candidates.length]));
    } else {
      const sum = Object.values(acc).reduce((a, b) => a + b, 0) || 1;
      support = Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v / sum]));
    }
    model = "national_blocs";
  }

  // Bounded relocation penalty: haircut first-preference share in the new home only.
  const penaltyNotes: Record<string, number> = {};
  if (constituencyId) {
    const penRows = await db
      .select({ id: politicians.id, relocationPenalty: politicians.relocationPenalty })
      .from(politicians)
      .where(inArray(politicians.id, polIds));
    for (const row of penRows) {
      const pen =
        row.relocationPenalty && typeof row.relocationPenalty === "object"
          ? (row.relocationPenalty as { constituencyId?: string; strength?: number })
          : null;
      if (!pen?.constituencyId || pen.constituencyId !== constituencyId) continue;
      const strength = Math.min(0.25, Math.max(0, Number(pen.strength) || 0));
      if (strength <= 0 || support[row.id] == null) continue;
      support[row.id] = Math.max(0, (support[row.id] ?? 0) * (1 - strength));
      penaltyNotes[row.id] = strength;
    }
    if (Object.keys(penaltyNotes).length) {
      const sum = Object.values(support).reduce((a, b) => a + b, 0) || 1;
      support = Object.fromEntries(Object.entries(support).map(([k, v]) => [k, v / sum]));
      model = `${model}+relocation_penalty`;
    }
  }

  const prev = (elec.hiddenState ?? {}) as Record<string, unknown>;
  await db
    .update(electionElectorates)
    .set({
      hiddenState: {
        ...prev,
        support,
        seed,
        salience: 0.55,
        nationalSalience: climate.nationalSalience,
        model,
        relocationPenalties: penaltyNotes,
      },
      updatedAt: new Date(),
    })
    .where(eq(electionElectorates.electionId, electionId));

  return { ok: true as const, model, candidateCount: candidates.length };
}

/** Rebuild every open election where this politician is on the ballot. */
export async function rebuildElectionsForPolitician(db: Database, politicianId: string) {
  const rows = await db
    .select({ electionId: candidacies.electionId })
    .from(candidacies)
    .innerJoin(elections, eq(candidacies.electionId, elections.id))
    .where(
      and(
        eq(candidacies.politicianId, politicianId),
        isNull(candidacies.withdrewAt),
        isNull(elections.resolvedAt),
      ),
    );
  let n = 0;
  for (const r of rows) {
    await rebuildElectionElectorate(db, r.electionId);
    n += 1;
  }
  return { rebuilt: n };
}
