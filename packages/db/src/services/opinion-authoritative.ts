import { and, desc, eq } from "drizzle-orm";
// delete via db.delete — drizzle query API
import { CANON_ISSUES } from "@lorsain/content/issues";
import type { Database } from "../index";
import { issueSalience, politicianPolicyPositions, statisticObservations, worldState } from "../schema";

function clamp01(n: number) {
  return Math.max(0.05, Math.min(0.95, n));
}

const BASELINE_SALIENCE: Record<string, number> = {
  ISS_LABOR: 0.55,
  ISS_WELFARE: 0.62,
  ISS_OWNERSHIP: 0.4,
  ISS_TRADE: 0.38,
  ISS_HOUSING: 0.58,
  ISS_CLIMATE: 0.52,
  ISS_LIBERTY: 0.44,
  ISS_IMMIGRATION: 0.48,
  ISS_POLICING: 0.5,
  ISS_DECENT: 0.35,
  ISS_EXEC: 0.36,
  ISS_REFORM: 0.42,
  ISS_CONCORD: 0.4,
  ISS_VASKARA: 0.37,
  ISS_DEFENSE: 0.41,
  ISS_COURTS: 0.39,
};

export async function ensureNationalIssueSalience(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { seeded: 0 };
  const existing = await db
    .select({ id: issueSalience.id })
    .from(issueSalience)
    .where(
      and(
        eq(issueSalience.geographyLevel, "national"),
        eq(issueSalience.geographyId, "TER"),
        eq(issueSalience.gameDate, ws.gameDate),
      ),
    )
    .limit(1);
  if (existing[0]) return { seeded: 0 };

  const rows = CANON_ISSUES.map((issue) => ({
    issueId: issue.id,
    geographyLevel: "national",
    geographyId: "TER",
    value: String(BASELINE_SALIENCE[issue.id] ?? 0.45),
    gameDate: ws.gameDate,
  }));
  if (rows.length) await db.insert(issueSalience).values(rows).onConflictDoNothing();
  return { seeded: rows.length };
}

export async function listNationalIssueSalience(db: Database) {
  await ensureNationalIssueSalience(db);
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return [];
  const rows = await db
    .select()
    .from(issueSalience)
    .where(
      and(
        eq(issueSalience.geographyLevel, "national"),
        eq(issueSalience.geographyId, "TER"),
        eq(issueSalience.gameDate, ws.gameDate),
      ),
    );
  return rows.map((r) => ({
    issueId: r.issueId,
    value: Number(r.value),
    gameDate: r.gameDate,
  }));
}

/** Nudge salience from latest national stats (bounded, not random). */
export async function advanceIssueSalienceFromStats(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { updated: 0 };
  await ensureNationalIssueSalience(db);

  const latest = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.geographyLevel, "national"),
        eq(statisticObservations.geographyId, "TER"),
      ),
    )
    .orderBy(desc(statisticObservations.gameDate))
    .limit(80);

  const byIndicator = new Map<string, number>();
  for (const row of latest) {
    if (!byIndicator.has(row.indicator)) byIndicator.set(row.indicator, Number(row.value));
  }

  let updated = 0;
  for (const issue of CANON_ISSUES) {
    const base = BASELINE_SALIENCE[issue.id] ?? 0.45;
    let delta = 0;
    for (const ind of issue.relatedIndicators) {
      const v = byIndicator.get(ind);
      if (v == null || !Number.isFinite(v)) continue;
      if (ind.includes("unemployment") || ind.includes("poverty") || ind.includes("crime")) {
        delta += Math.max(0, (v - 6) * 0.01);
      } else if (ind.includes("housing")) {
        delta += Math.max(0, (v - 5) * 0.02);
      } else if (ind.includes("inflation")) {
        delta += Math.max(0, (v - 2) * 0.015);
      } else if (ind === "carbon_emissions") {
        delta += Math.max(0, (v - 300) * 0.0002);
      }
    }
    const next = clamp01(base + Math.min(0.25, delta));
    await db
      .insert(issueSalience)
      .values({
        issueId: issue.id,
        geographyLevel: "national",
        geographyId: "TER",
        value: String(Number(next.toFixed(4))),
        gameDate: ws.gameDate,
      })
      .onConflictDoNothing();
    await db
      .update(issueSalience)
      .set({ value: String(Number(next.toFixed(4))), updatedAt: new Date() })
      .where(
        and(
          eq(issueSalience.issueId, issue.id),
          eq(issueSalience.geographyLevel, "national"),
          eq(issueSalience.geographyId, "TER"),
          eq(issueSalience.gameDate, ws.gameDate),
        ),
      );
    updated += 1;
  }
  return { updated };
}

export async function getPoliticianPositions(db: Database, politicianId: string) {
  const rows = await db
    .select()
    .from(politicianPolicyPositions)
    .where(eq(politicianPolicyPositions.politicianId, politicianId));
  return rows.map((r) => ({
    issueId: r.issueId,
    position: Number(r.position),
    note: r.note,
    updatedAt: r.updatedAt,
  }));
}

export async function setPoliticianPosition(
  db: Database,
  politicianId: string,
  issueId: string,
  position: number,
  note?: string | null,
  opts?: { isInitialSet?: boolean },
) {
  if (!CANON_ISSUES.some((i) => i.id === issueId)) {
    return { ok: false as const, error: "unknown_issue" };
  }
  const clamped = Math.max(-1, Math.min(1, position));
  const existing = await db
    .select()
    .from(politicianPolicyPositions)
    .where(
      and(
        eq(politicianPolicyPositions.politicianId, politicianId),
        eq(politicianPolicyPositions.issueId, issueId),
      ),
    )
    .limit(1);

  const previous = existing[0] ? Number(existing[0].position) : null;

  if (existing[0]) {
    await db
      .update(politicianPolicyPositions)
      .set({
        position: String(clamped),
        note: note ?? existing[0].note,
        updatedAt: new Date(),
      })
      .where(eq(politicianPolicyPositions.id, existing[0].id));
  } else {
    await db.insert(politicianPolicyPositions).values({
      politicianId,
      issueId,
      position: String(clamped),
      note: note ?? null,
    });
  }

  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { maybeApplyPersonalIdeologyChangePenalty } = await import("./ideology-change-penalties");
  await maybeApplyPersonalIdeologyChangePenalty({
    meta: ws?.metadata,
    politicianId,
    issueId,
    previous,
    next: clamped,
    isInitialSet: opts?.isInitialSet === true || previous == null,
  });

  // Natural consequence: refresh open-election electorates so *held* positions affect support.
  // This is not an artificial change-of-ideology penalty.
  try {
    const { rebuildElectionsForPolitician } = await import("./electorate-rebuild");
    await rebuildElectionsForPolitician(db, politicianId);
  } catch {
    // Electorate rebuild is best-effort outside election windows
  }
  return { ok: true as const, position: clamped };
}

/** Explicit unset: delete a persisted personal position (distinct from neutral 0). */
export async function clearPoliticianPosition(
  db: Database,
  politicianId: string,
  issueId: string,
  opts?: { isInitialSet?: boolean },
) {
  if (!CANON_ISSUES.some((i) => i.id === issueId)) {
    return { ok: false as const, error: "unknown_issue" };
  }
  const existing = await db
    .select()
    .from(politicianPolicyPositions)
    .where(
      and(
        eq(politicianPolicyPositions.politicianId, politicianId),
        eq(politicianPolicyPositions.issueId, issueId),
      ),
    )
    .limit(1);
  const previous = existing[0] ? Number(existing[0].position) : null;
  if (existing[0]) {
    await db
      .delete(politicianPolicyPositions)
      .where(eq(politicianPolicyPositions.id, existing[0].id));
  }

  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { maybeApplyPersonalIdeologyChangePenalty } = await import("./ideology-change-penalties");
  await maybeApplyPersonalIdeologyChangePenalty({
    meta: ws?.metadata,
    politicianId,
    issueId,
    previous,
    next: null,
    isInitialSet: opts?.isInitialSet === true,
  });

  try {
    const { rebuildElectionsForPolitician } = await import("./electorate-rebuild");
    await rebuildElectionsForPolitician(db, politicianId);
  } catch {
    // best-effort
  }
  return { ok: true as const, position: null as null };
}
