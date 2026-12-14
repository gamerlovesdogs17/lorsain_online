/**
 * Authoritative legislative service — shared by web routes and sim-worker.
 * Narrative text ≠ mechanical effects. Only validated POLICY_LEVERS apply.
 */
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "../index";
import {
  assemblySeats,
  billAmendments,
  billDebateMessages,
  billReferrals,
  bills,
  billVersions,
  committees,
  legislativeBallots,
  legislativeVotes,
  offices,
  officeHolders,
  npcAgentGoals,
  npcAgentMemories,
  npcAgentProfiles,
  npcAgentRelationships,
  parties,
  partyMemberships,
  POLICY_LEVERS,
  policyEffectLedger,
  politicians,
  whipInstructions,
  worldState,
  type PolicyLeverId,
} from "../schema";
import {
  ABSOLUTE_MAJORITY,
  CONSTITUTIONAL_OVERRIDE_THRESHOLD,
  billPassed,
  type VoteThresholdKind,
} from "@lorsain/content/thresholds";
import { maySimulateAsNpc } from "./population-authoritative";
import {
  applyCatalogueProvisionsToMeta,
  mergeProvisionsById,
} from "./operative-law";

export type PolicyProvision = {
  /** Legacy lever+delta form (still accepted). */
  lever?: PolicyLeverId | string;
  delta?: number;
  note?: string;
  /** Catalogue-backed provision selection. */
  provisionId?: string;
  optionId?: string;
  issueId?: string;
  label?: string;
  change?: string;
  direction?: number;
  magnitude?: number;
  fiscalImpact?: number | null;
};

const LEGAL_TRANSITIONS: Record<string, string[]> = {
  draft: ["introduced"],
  introduced: ["in_committee", "failed"],
  in_committee: ["committee_reported", "failed"],
  committee_reported: ["floor", "failed"],
  floor: ["voting", "failed"],
  voting: ["passed_assembly", "failed"],
  passed_assembly: ["enacted", "returned"],
  returned: ["override_voting", "failed", "expired"],
  override_voting: ["enacted", "failed"],
  enacted: [],
  failed: [],
  expired: [],
};

export function canTransition(from: string, to: string): boolean {
  return (LEGAL_TRANSITIONS[from] ?? []).includes(to);
}

export function validateProvisions(
  provisions: PolicyProvision[],
): { ok: true; provisions: PolicyProvision[] } | { ok: false; error: string } {
  const allowed = new Set<string>(POLICY_LEVERS);
  const out: PolicyProvision[] = [];
  for (const p of provisions) {
    if (p.provisionId && p.optionId) {
      out.push({
        provisionId: p.provisionId,
        optionId: p.optionId,
        issueId: p.issueId,
        label: p.label,
        change: p.change,
        direction: p.direction,
        magnitude: p.magnitude,
        fiscalImpact: p.fiscalImpact ?? null,
        note: p.note ?? p.change,
      });
      continue;
    }
    if (!p.lever || !allowed.has(p.lever)) {
      return { ok: false, error: `Unknown policy lever: ${p.lever ?? "(missing)"}` };
    }
    if (!Number.isFinite(p.delta) || Math.abs(p.delta!) > 1) {
      return { ok: false, error: `Delta out of range for ${p.lever} (max ±1)` };
    }
    out.push({ lever: p.lever, delta: p.delta, note: p.note });
  }
  return { ok: true, provisions: out };
}

/** Hard-reject constitutionally unavailable catalogue choices; soft warnings are non-blocking. */
async function rejectIfConstitutionallyUnavailable(
  db: Database,
  provisions: PolicyProvision[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const {
      assessBillConstitutionality,
      constitutionalityRejection,
      FOUNDING_CONSTITUTIONAL_ORDER,
    } = await import("@lorsain/content/legislature");
    const policyItems = provisions
      .filter((p) => p.provisionId && p.optionId)
      .map((p) => ({
        provisionId: p.provisionId!,
        optionId: p.optionId!,
        issueId: p.issueId ?? "ISS_GENERAL",
        direction: typeof p.direction === "number" ? p.direction : 0,
        magnitude: typeof p.magnitude === "number" ? p.magnitude : 0,
        fiscalImpact: p.fiscalImpact ?? null,
      }));
    if (!policyItems.length) return { ok: true };
    const [ws] = await db.select().from(worldState).limit(1);
    const meta = (ws?.metadata ?? {}) as Record<string, unknown>;
    const liveOrder =
      meta.constitutionalOrder && typeof meta.constitutionalOrder === "object"
        ? { ...FOUNDING_CONSTITUTIONAL_ORDER, ...(meta.constitutionalOrder as object) }
        : FOUNDING_CONSTITUTIONAL_ORDER;
    const assessment = assessBillConstitutionality(policyItems, liveOrder);
    const rejection = constitutionalityRejection(assessment);
    if (rejection) return { ok: false, error: rejection.message };
  } catch {
    /* catalogue assessor unavailable — continue */
  }
  return { ok: true };
}

export async function isSittingMember(db: Database, politicianId: string): Promise<boolean> {
  const seat = await db
    .select({ id: assemblySeats.id })
    .from(assemblySeats)
    .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)))
    .limit(1);
  return Boolean(seat[0]);
}

export async function getPresidentId(db: Database): Promise<string | null> {
  const off = await db
    .select({ id: offices.id })
    .from(offices)
    .where(eq(offices.officeType, "president"))
    .limit(1);
  if (!off[0]) return null;
  const hold = await db
    .select({ politicianId: officeHolders.politicianId })
    .from(officeHolders)
    .where(and(eq(officeHolders.officeId, off[0].id), isNull(officeHolders.vacatedAt)))
    .limit(1);
  return hold[0]?.politicianId ?? null;
}

export async function introduceBill(
  db: Database,
  opts: {
    politicianId: string;
    title: string;
    summary?: string;
    body?: string;
    provisions?: PolicyProvision[];
    metadata?: Record<string, unknown>;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "introduce_bill");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  if (!(await isSittingMember(db, opts.politicianId))) {
    return { ok: false as const, error: "Only sitting Assembly members may introduce bills" };
  }
  const validated = validateProvisions(opts.provisions ?? []);
  if (!validated.ok) return validated;
  const constitutionality = await rejectIfConstitutionallyUnavailable(db, validated.provisions);
  if (!constitutionality.ok) return { ok: false as const, error: constitutionality.error };

  const ws = await db.select().from(worldState).limit(1);
  const tick = ws[0]?.tickIndex ?? 0;
  const year = (ws[0]?.gameDate ?? "2028").slice(0, 4);
  const seqRows = await db.select({ id: bills.id }).from(bills);
  const seq = seqRows.length + 1;
  const base = opts.title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 8);
  let code = `B-${year}-${String(seq).padStart(3, "0")}`;
  const clash = await db.select({ id: bills.id }).from(bills).where(eq(bills.shortCode, code)).limit(1);
  if (clash[0]) code = `B-${base || "BILL"}-${tick}-${Date.now().toString(36).slice(-4)}`;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(bills)
      .values({
        title: opts.title.trim(),
        shortCode: code,
        summary: opts.summary?.trim() || null,
        body: opts.body?.trim() || null,
        introducedBy: opts.politicianId,
        jurisdiction: "national",
        status: "introduced",
        provisions: validated.provisions,
        threshold: "absolute_majority",
        metadata: opts.metadata ?? {},
      })
      .returning();
    await tx.insert(billVersions).values({
      billId: row!.id,
      version: 1,
      title: row!.title,
      summary: row!.summary,
      body: row!.body,
      provisions: validated.provisions,
      createdBy: opts.politicianId,
      note: "Introduction",
    });
    return { ok: true as const, bill: row! };
  });
}

export async function referBillToCommittee(
  db: Database,
  opts: { billId: string; committeeId: string },
) {
  const bill = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
  if (!bill || !canTransition(bill.status, "in_committee")) {
    return { ok: false as const, error: "Bill not eligible for committee referral" };
  }
  await db.transaction(async (tx) => {
    await tx.insert(billReferrals).values({
      billId: opts.billId,
      committeeId: opts.committeeId,
    });
    await tx.update(bills).set({ status: "in_committee" }).where(eq(bills.id, opts.billId));
  });
  return { ok: true as const };
}

export async function reportFromCommittee(
  db: Database,
  opts: {
    billId: string;
    recommendation: "advance" | "amend" | "kill";
    report?: string;
  },
) {
  const bill = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
  if (!bill || bill.status !== "in_committee") {
    return { ok: false as const, error: "Bill not in committee" };
  }
  const next = opts.recommendation === "kill" ? "failed" : "committee_reported";
  await db.transaction(async (tx) => {
    await tx
      .update(billReferrals)
      .set({
        reportedAt: new Date(),
        report: opts.report ?? null,
        recommendation: opts.recommendation,
      })
      .where(and(eq(billReferrals.billId, opts.billId), isNull(billReferrals.reportedAt)));
    await tx
      .update(bills)
      .set({
        status: next,
        resolvedAt: next === "failed" ? new Date() : null,
      })
      .where(eq(bills.id, opts.billId));
  });
  return { ok: true as const };
}

export async function scheduleFloor(
  db: Database,
  opts: { billId: string },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "schedule_floor");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const bill = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
  if (!bill || !canTransition(bill.status, "floor")) {
    // Allow introduced → floor when committees deferred in MVP fixture
    if (bill && (bill.status === "introduced" || bill.status === "committee_reported")) {
      await db.update(bills).set({ status: "floor" }).where(eq(bills.id, opts.billId));
      return { ok: true as const };
    }
    return { ok: false as const, error: "Bill not ready for floor" };
  }
  await db.update(bills).set({ status: "floor" }).where(eq(bills.id, opts.billId));
  return { ok: true as const };
}

async function latestBillVersion(tx: Database, billId: string): Promise<number> {
  const rows = await tx
    .select({ version: billVersions.version })
    .from(billVersions)
    .where(eq(billVersions.billId, billId))
    .orderBy(desc(billVersions.version))
    .limit(1);
  return rows[0]?.version ?? 1;
}

export async function openLegislativeVote(
  db: Database,
  opts: {
    billId: string;
    purpose: "passage" | "override" | "amendment";
    closesAt: Date;
    opensAt?: Date;
    thresholdKind?: VoteThresholdKind;
    billVersion?: number;
    amendmentId?: string;
    /** Actor opening the vote — Speaker / admin / authorized role enforced by caller + status lock. */
    openedByPoliticianId?: string;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "open_legislative_vote");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const [wsOpen] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { resolveSimulationNow: resolveSimOpen } = await import("@lorsain/sim-core");
  const opensAt = opts.opensAt ?? resolveSimOpen(wsOpen?.metadata);

  try {
    return await db.transaction(async (tx) => {
      // Serialize concurrent openers on this bill
      await tx.execute(sql`select id from bills where id = ${opts.billId} for update`);
      const bill = (await tx.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
      if (!bill) return { ok: false as const, error: "missing bill" };

      let expectedStatus: string | string[] = ["floor", "introduced", "committee_reported"];
      let nextStatus = "voting";
      let threshold: VoteThresholdKind = opts.thresholdKind ?? "absolute_majority";

      if (opts.purpose === "override") {
        expectedStatus = "returned";
        nextStatus = "override_voting";
        threshold = "constitutional_override";
        if (bill.status !== "returned") {
          return {
            ok: false as const,
            error: "Override is only available after a presidential return",
          };
        }
      } else if (opts.purpose === "amendment") {
        if (!["in_committee", "floor", "committee_reported"].includes(bill.status)) {
          return { ok: false as const, error: "Bill not amendable in current status" };
        }
        if (!opts.amendmentId) {
          return { ok: false as const, error: "An amendment reference is required for amendment votes" };
        }
      } else {
        // passage
        const okStatuses = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
        if (!okStatuses.includes(bill.status)) {
          return { ok: false as const, error: `Bill status ${bill.status} cannot open a passage vote` };
        }
      }

      // Reject duplicate open votes for the same purpose
      const openExisting = await tx
        .select({ id: legislativeVotes.id })
        .from(legislativeVotes)
        .where(
          and(
            eq(legislativeVotes.billId, opts.billId),
            eq(legislativeVotes.purpose, opts.purpose),
            eq(legislativeVotes.status, "open"),
          ),
        )
        .limit(1);
      if (openExisting[0]) {
        return { ok: false as const, error: "An open vote of this purpose already exists" };
      }

      const version = opts.billVersion ?? (await latestBillVersion(tx as unknown as Database, opts.billId));

      const [vote] = await tx
        .insert(legislativeVotes)
        .values({
          billId: opts.billId,
          purpose: opts.purpose,
          billVersion: version,
          thresholdKind: threshold,
          status: "open",
          opensAt,
          closesAt: opts.closesAt,
          metadata: {
            ...(opts.amendmentId ? { amendmentId: opts.amendmentId } : {}),
            openedByPoliticianId: opts.openedByPoliticianId ?? null,
          },
        })
        .returning();

      if (opts.purpose === "passage") {
        const updated = await tx
          .update(bills)
          .set({
            status: nextStatus,
            voteOpensAt: opensAt,
            voteClosesAt: opts.closesAt,
            threshold,
          })
          .where(
            and(
              eq(bills.id, opts.billId),
              sql`${bills.status} in ('floor','introduced','committee_reported')`,
            ),
          )
          .returning({ id: bills.id });
        if (!updated[0]) {
          throw new Error("lost_race_opening_passage_vote");
        }
      } else if (opts.purpose === "override") {
        const updated = await tx
          .update(bills)
          .set({
            status: nextStatus,
            voteOpensAt: opensAt,
            voteClosesAt: opts.closesAt,
            threshold,
          })
          .where(and(eq(bills.id, opts.billId), eq(bills.status, "returned")))
          .returning({ id: bills.id });
        if (!updated[0]) {
          throw new Error("lost_race_opening_override_vote");
        }
      }

      return { ok: true as const, vote: vote! };
    });
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "vote open failed",
    };
  }
}

export async function castLegislativeBallot(
  db: Database,
  opts: {
    voteId: string;
    politicianId: string;
    vote: "yes" | "no" | "abstain";
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "cast_legislative_ballot");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  if (!(await isSittingMember(db, opts.politicianId))) {
    return { ok: false as const, error: "Not a sitting member" };
  }
  const vote = (await db.select().from(legislativeVotes).where(eq(legislativeVotes.id, opts.voteId)).limit(1))[0];
  if (!vote || vote.status !== "open") return { ok: false as const, error: "Vote not open" };
  const [wsClock] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { resolveSimulationNow } = await import("@lorsain/sim-core");
  const now = resolveSimulationNow(wsClock?.metadata).getTime();
  if (now < vote.opensAt.getTime()) return { ok: false as const, error: "Vote not yet open" };
  if (now > vote.closesAt.getTime()) return { ok: false as const, error: "Vote closed" };

  const whip = await db
    .select()
    .from(whipInstructions)
    .innerJoin(partyMemberships, and(
      eq(partyMemberships.partyId, whipInstructions.partyId),
      eq(partyMemberships.politicianId, opts.politicianId),
      isNull(partyMemberships.leftAt),
    ))
    .where(eq(whipInstructions.voteId, opts.voteId))
    .limit(1);
  const followed = whip[0] ? whip[0].whip_instructions.recommendation === opts.vote : null;

  try {
    await db
      .insert(legislativeBallots)
      .values({
        voteId: opts.voteId,
        politicianId: opts.politicianId,
        vote: opts.vote,
        followedWhip: followed,
      })
      .onConflictDoUpdate({
        target: [legislativeBallots.voteId, legislativeBallots.politicianId],
        set: { vote: opts.vote, votedAt: new Date(), followedWhip: followed },
      });
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "ballot failed" };
  }
  return { ok: true as const };
}

export type NpcBallotContext = {
  /** Active goal types (seek_office, increase_influence, reputation, …) */
  goals?: string[];
  /** Mean affinity toward humans / allies (−1..1) */
  relationshipBias?: number;
  /** Recent memory valence sum toward legislative topics */
  memoryValence?: number;
  partyLoyalty?: number;
  ambition?: number;
  /**
   * Loyal-opposition lean (typically negative) on government-sponsored bills.
   * From AHD oppositionBehavior — does not replace ideology.
   */
  oppositionBias?: number;
};

/** Dimension-aware NPC vote — ideology first, then goals/relationships/memories. */
export function npcEvaluateProvisions(opts: {
  ideology: Record<string, number>;
  provisions: PolicyProvision[];
  partyShort: string | null;
  whip?: string | null;
  agent?: NpcBallotContext;
}): "yes" | "no" | "abstain" {
  const LEVER_AXIS: Record<string, keyof typeof opts.ideology | string> = {
    welfare_generosity: "economic",
    tax_progressivity: "economic",
    labor_protection: "economic",
    housing_support: "economic",
    climate_ambition: "green",
    policing_intensity: "authority",
    immigration_openness: "nationalism",
    defense_spending: "authority",
    institutional_reform: "social",
    executive_authority: "authority",
  };
  let score = 0;
  for (const p of opts.provisions) {
    if (!p.lever || typeof p.delta !== "number") continue;
    const axis = LEVER_AXIS[p.lever] ?? "economic";
    const lean = opts.ideology[axis] ?? 0;
    const delta = p.delta;
    // Positive delta on welfare aligns with left (positive economic in canon LAB sense ~ +)
    // Map: higher economic ideology → prefer higher welfare/labor; lower → oppose
    if (axis === "economic") score += lean * delta;
    else if (axis === "green") score += (opts.ideology.green ?? 0) * delta;
    else if (axis === "authority") score += (opts.ideology.authority ?? 0) * delta;
    else if (axis === "nationalism") score += -(opts.ideology.nationalism ?? 0) * delta; // openness vs nationalism
    else score += lean * delta * 0.5;
  }
  if (opts.partyShort === "LAB" || opts.partyShort === "GRN") score += 0.08;
  if (opts.partyShort === "NU" || opts.partyShort === "PM") score -= 0.05;

  const agent = opts.agent;
  if (agent) {
    const loyalty = agent.partyLoyalty ?? 0.5;
    // High loyalty follows whip more tightly; low loyalty resists
    const whipMul = 0.15 + loyalty * 0.35;
    if (opts.whip === "yes") score += whipMul;
    if (opts.whip === "no") score -= whipMul;
    if (agent.goals?.includes("seek_office")) {
      // Office-seekers hew closer to party line when whipped
      if (opts.whip === "yes") score += 0.12;
      if (opts.whip === "no") score -= 0.12;
    }
    if (agent.goals?.includes("increase_influence")) {
      score += (agent.relationshipBias ?? 0) * 0.18;
    }
    // Memories of human allies / rivals nudge without overriding ideology
    score += Math.max(-0.2, Math.min(0.2, (agent.memoryValence ?? 0) * 0.08));
    if (typeof agent.oppositionBias === "number" && agent.oppositionBias !== 0) {
      score += agent.oppositionBias;
    }
    if ((agent.ambition ?? 0.5) > 0.7 && opts.whip == null) {
      // Ambitious free agents amplify their ideological conviction
      score *= 1.08;
    }
  } else {
    if (opts.whip === "yes") score += 0.25;
    if (opts.whip === "no") score -= 0.25;
  }

  if (opts.whip === "abstain") return Math.abs(score) < 0.2 ? "abstain" : score > 0 ? "yes" : "no";
  if (Math.abs(score) < 0.08) return "abstain";
  return score > 0 ? "yes" : "no";
}

export async function applyNpcBallots(db: Database, voteId: string) {
  const vote = (await db.select().from(legislativeVotes).where(eq(legislativeVotes.id, voteId)).limit(1))[0];
  if (!vote || vote.status !== "open") return { applied: 0 };
  const bill = (await db.select().from(bills).where(eq(bills.id, vote.billId)).limit(1))[0];
  // Prefer the immutable version recorded on the vote
  const ver = await db
    .select()
    .from(billVersions)
    .where(and(eq(billVersions.billId, vote.billId), eq(billVersions.version, vote.billVersion)))
    .limit(1);
  const provisions = ((ver[0]?.provisions ?? bill?.provisions) ?? []) as PolicyProvision[];

  // Sponsor party for loyal-opposition bias (AHD oppositionBehavior adaptation)
  let sponsorPartyId: string | null = null;
  let governingPartyId: string | null = null;
  let oppositionPartyId: string | null = null;
  if (bill?.introducedBy) {
    const [sp] = await db
      .select({ partyId: partyMemberships.partyId })
      .from(partyMemberships)
      .where(
        and(eq(partyMemberships.politicianId, bill.introducedBy), isNull(partyMemberships.leftAt)),
      )
      .limit(1);
    sponsorPartyId = sp?.partyId ?? null;
  }
  {
    const [wsRow] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
    const meta = wsRow?.metadata;
    if (meta && typeof meta === "object") {
      const m = meta as Record<string, unknown>;
      if (typeof m.governingPartyId === "string") governingPartyId = m.governingPartyId;
      if (typeof m.oppositionPartyId === "string") oppositionPartyId = m.oppositionPartyId;
    }
  }

  const members = await db
    .select({
      politicianId: assemblySeats.politicianId,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
      traits: politicians.npcTraits,
    })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`));

  const existing = await db
    .select({ politicianId: legislativeBallots.politicianId })
    .from(legislativeBallots)
    .where(eq(legislativeBallots.voteId, voteId));
  const voted = new Set(existing.map((v) => v.politicianId));

  let applied = 0;
  for (const m of members) {
    // Reserve / retired NPCs never cast simulated ballots
    if (!m.politicianId || !maySimulateAsNpc(m) || voted.has(m.politicianId)) continue;
    const mem = await db
      .select({ short: parties.shortName, partyId: parties.id })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, m.politicianId), isNull(partyMemberships.leftAt)))
      .limit(1);
    const whip = mem[0]
      ? await db
          .select()
          .from(whipInstructions)
          .where(
            and(
              eq(whipInstructions.voteId, voteId),
              eq(whipInstructions.partyId, mem[0].partyId),
            ),
          )
          .limit(1)
      : [];
    const [profile] = await db
      .select()
      .from(npcAgentProfiles)
      .where(eq(npcAgentProfiles.politicianId, m.politicianId))
      .limit(1);
    const { resolvePoliticianIdeology, legislativeIdeologyAxes } = await import(
      "./ideology-resolution"
    );
    const resolved = await resolvePoliticianIdeology(db, m.politicianId);
    const ideology = legislativeIdeologyAxes(resolved) as Record<string, number>;

    const goals = await db
      .select({ goalType: npcAgentGoals.goalType })
      .from(npcAgentGoals)
      .where(
        and(eq(npcAgentGoals.politicianId, m.politicianId), eq(npcAgentGoals.status, "active")),
      )
      .limit(8);
    const rels = await db
      .select({ affinity: npcAgentRelationships.affinity })
      .from(npcAgentRelationships)
      .where(eq(npcAgentRelationships.fromPoliticianId, m.politicianId))
      .limit(40);
    const relationshipBias =
      rels.length === 0
        ? 0
        : rels.reduce((s, r) => s + Number(r.affinity), 0) / rels.length;
    const memories = await db
      .select({ valence: npcAgentMemories.valence, kind: npcAgentMemories.kind })
      .from(npcAgentMemories)
      .where(eq(npcAgentMemories.politicianId, m.politicianId))
      .orderBy(desc(npcAgentMemories.createdAt))
      .limit(12);
    const memoryValence = memories.reduce((s, row) => s + Number(row.valence), 0);
    const { loadLegislativeCommitmentBias } = await import("./political-commitments");
    const commitmentBias = await loadLegislativeCommitmentBias(
      db,
      m.politicianId,
      vote.billId,
    );
    const { loadCaucusBallotBias } = await import("./caucus-activity-authoritative");
    const issueLean: Record<string, number> = {};
    for (const p of provisions) {
      if (p.lever && typeof p.delta === "number") issueLean[String(p.lever)] = p.delta;
      if (p.provisionId && typeof p.delta === "number") issueLean[p.provisionId] = p.delta;
    }
    const caucusBias = await loadCaucusBallotBias(db, {
      politicianId: m.politicianId,
      billId: vote.billId,
      provisionIssueLean: issueLean,
    });
    const { computeOppositionVoteBias } = await import("@lorsain/sim-core");
    const oppositionBias = computeOppositionVoteBias({
      voterPartyId: mem[0]?.partyId,
      sponsorPartyId,
      governingPartyId,
      oppositionPartyId,
      loyalty: profile ? Number(profile.partyLoyalty) : 0.55,
    });

    const choice = npcEvaluateProvisions({
      ideology,
      provisions,
      partyShort: mem[0]?.short ?? null,
      whip: whip[0]?.recommendation ?? null,
      agent: {
        goals: goals.map((g) => g.goalType),
        relationshipBias: relationshipBias + commitmentBias + caucusBias,
        memoryValence,
        partyLoyalty: profile ? Number(profile.partyLoyalty) : undefined,
        ambition: profile ? Number(profile.ambition) : undefined,
        oppositionBias,
      },
    });
    await db.insert(legislativeBallots).values({
      voteId,
      politicianId: m.politicianId,
      vote: choice,
      followedWhip: whip[0] ? whip[0].recommendation === choice : null,
    });
    try {
      const { settleLegislativeCommitmentsForBallot } = await import("./political-commitments");
      const [wsSettle] = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);
      await settleLegislativeCommitmentsForBallot(db, {
        npcPoliticianId: m.politicianId,
        billId: vote.billId,
        vote: choice,
        gameDate: wsSettle?.gameDate ?? "",
      });
    } catch {
      /* non-fatal */
    }
    applied += 1;
  }
  return { applied };
}

export async function resolveLegislativeVote(db: Database, voteId: string) {
  const vote = (await db.select().from(legislativeVotes).where(eq(legislativeVotes.id, voteId)).limit(1))[0];
  if (!vote) return { ok: false as const, error: "missing vote" };
  if (vote.status === "resolved") return { ok: true as const, alreadyResolved: true, vote };
  if (vote.status !== "open") return { ok: false as const, error: "not open" };
  {
    const [wsClock] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
    const { resolveSimulationNow } = await import("@lorsain/sim-core");
    const now = resolveSimulationNow(wsClock?.metadata);
    if (now.getTime() < vote.closesAt.getTime()) {
      return { ok: false as const, error: "Vote still open" };
    }
  }

  await applyNpcBallots(db, voteId);

  const ballots = await db
    .select()
    .from(legislativeBallots)
    .where(eq(legislativeBallots.voteId, voteId));
  const yes = ballots.filter((b) => b.vote === "yes").length;
  const no = ballots.filter((b) => b.vote === "no").length;
  const abstain = ballots.filter((b) => b.vote === "abstain").length;
  const kind = vote.thresholdKind as VoteThresholdKind;
  const { resolveConstitutionalRules } = await import("./constitution-authoritative");
  const [wsRules] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const rules = resolveConstitutionalRules((wsRules?.metadata ?? {}) as Record<string, unknown>);
  const passed = billPassed(yes, no, kind, undefined, {
    overrideFraction: rules.vetoOverrideFraction,
    authorizedSeats: rules.assemblySeats,
  });

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(legislativeVotes)
      .set({
        status: "resolved",
        yesCount: yes,
        noCount: no,
        abstainCount: abstain,
        passed,
        resolvedAt: new Date(),
      })
      .where(and(eq(legislativeVotes.id, voteId), eq(legislativeVotes.status, "open")))
      .returning();
    if (!updated) {
      return { ok: true as const, alreadyResolved: true, vote };
    }

    const bill = (await tx.select().from(bills).where(eq(bills.id, vote.billId)).limit(1))[0]!;
    if (vote.purpose === "passage") {
      await tx
        .update(bills)
        .set({
          yesCount: yes,
          noCount: no,
          abstainCount: abstain,
          status: passed ? "passed_assembly" : "failed",
          resolvedAt: passed ? null : new Date(),
        })
        .where(eq(bills.id, bill.id));
    } else if (vote.purpose === "override") {
      if (passed) {
        await enactBillTx(tx, bill.id);
      } else {
        await tx
          .update(bills)
          .set({ status: "failed", resolvedAt: new Date() })
          .where(eq(bills.id, bill.id));
      }
    } else if (vote.purpose === "amendment") {
      const amendmentId = (vote.metadata as { amendmentId?: string })?.amendmentId;
      if (amendmentId) {
        await tx
          .update(billAmendments)
          .set({
            status: passed ? "adopted" : "rejected",
            resolvedAt: new Date(),
          })
          .where(eq(billAmendments.id, amendmentId));
        if (passed) {
          const amd = (
            await tx.select().from(billAmendments).where(eq(billAmendments.id, amendmentId)).limit(1)
          )[0];
          if (amd) {
            const versions = await tx
              .select({ version: billVersions.version })
              .from(billVersions)
              .where(eq(billVersions.billId, bill.id))
              .orderBy(desc(billVersions.version))
              .limit(1);
            const nextVer = (versions[0]?.version ?? 1) + 1;
            const provisions = mergeProvisionsById(
              ((bill.provisions ?? []) as PolicyProvision[]) as unknown as Array<
                Record<string, unknown>
              >,
              ((amd.provisionsDelta ?? []) as PolicyProvision[]) as unknown as Array<
                Record<string, unknown>
              >,
            ) as PolicyProvision[];
            const body = amd.bodyDelta ? `${bill.body ?? ""}\n\n${amd.bodyDelta}` : bill.body;
            await tx
              .update(bills)
              .set({ body, provisions, status: bill.status === "voting" ? "floor" : bill.status })
              .where(eq(bills.id, bill.id));
            await tx.insert(billVersions).values({
              billId: bill.id,
              version: nextVer,
              title: bill.title,
              summary: bill.summary,
              body,
              provisions,
              note: `Amendment adopted: ${amd.title}`,
              createdBy: amd.sponsorId,
            });
          }
        }
      }
    }

    return {
      ok: true as const,
      vote: updated,
      passed,
      yes,
      no,
      abstain,
      threshold: kind === "constitutional_override" ? CONSTITUTIONAL_OVERRIDE_THRESHOLD : ABSOLUTE_MAJORITY,
    };
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function enactBillTx(tx: any, billId: string) {
  const bill = (await tx.select().from(bills).where(eq(bills.id, billId)).limit(1))[0];
  if (!bill) throw new Error("missing bill");
  if (bill.status === "enacted") return; // idempotent

  const provisions = (bill.provisions ?? []) as PolicyProvision[];
  for (const p of provisions) {
    const key = p.provisionId
      ? `${bill.shortCode}:${p.provisionId}:${p.optionId ?? "repeal"}`
      : `${bill.shortCode}:${p.lever}:${p.delta}`;
    await tx
      .insert(policyEffectLedger)
      .values({
        billId: bill.id,
        billShortCode: bill.shortCode,
        lever: String(p.lever ?? p.provisionId ?? "catalogue"),
        delta: String(p.delta ?? p.direction ?? 0),
        idempotencyKey: key,
      })
      .onConflictDoNothing();
  }

  const ws = await tx.select().from(worldState).limit(1);
  if (ws[0]) {
    let meta = (ws[0].metadata ?? {}) as Record<string, unknown>;
    const policy = { ...((meta.policyState ?? {}) as Record<string, number>) };
    const ledger = await tx
      .select()
      .from(policyEffectLedger)
      .where(eq(policyEffectLedger.billId, bill.id));
    for (const row of ledger) {
      if (row.lever === "catalogue") continue;
      policy[row.lever] = (policy[row.lever] ?? 0) + Number(row.delta);
    }
    const enacted = Array.isArray(meta.enactedBills) ? [...(meta.enactedBills as string[])] : [];
    if (!enacted.includes(bill.shortCode)) enacted.push(bill.shortCode);

    const applied = applyCatalogueProvisionsToMeta({
      meta: { ...meta, policyState: policy, enactedBills: enacted },
      provisions,
      lawId: bill.id,
      lawTitle: bill.title,
      enactedDate: String(ws[0].gameDate ?? new Date().toISOString().slice(0, 10)),
    });
    meta = applied.meta;

    await tx
      .update(worldState)
      .set({ metadata: meta })
      .where(eq(worldState.id, ws[0].id));
  }

  await tx
    .update(bills)
    .set({
      status: "enacted",
      presidentialDecision: bill.presidentialDecision ?? "signed_or_overridden",
      resolvedAt: new Date(),
    })
    .where(eq(bills.id, billId));
}

export async function presidentialReview(
  db: Database,
  opts: {
    billId: string;
    actorPoliticianId: string | null;
    decision: "sign" | "return";
    note?: string;
    allowNpc?: boolean;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "presidential_review");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const bill = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
  if (!bill || bill.status !== "passed_assembly") {
    return { ok: false as const, error: "Bill not awaiting presidential review" };
  }
  const presidentId = await getPresidentId(db);
  if (!presidentId) return { ok: false as const, error: "No president in office" };

  if (opts.actorPoliticianId) {
    if (opts.actorPoliticianId !== presidentId) {
      return { ok: false as const, error: "Only the President may sign or return bills" };
    }
  } else if (!opts.allowNpc) {
    return { ok: false as const, error: "Presidential actor required" };
  }

  if (opts.decision === "sign") {
    try {
      await db.transaction(async (tx) => {
        const claimed = await tx
          .update(bills)
          .set({
            presidentialDecision: "signed",
            presidentialNote: opts.note ?? "Signed by the President",
          })
          .where(and(eq(bills.id, opts.billId), eq(bills.status, "passed_assembly")))
          .returning({ id: bills.id });
        if (!claimed[0]) throw new Error("presidential_claim_lost");
        await enactBillTx(tx, opts.billId);
      });
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "sign failed",
      };
    }
    const updated = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0]!;
    return { ok: true as const, bill: updated };
  }

  const [updated] = await db
    .update(bills)
    .set({
      status: "returned",
      presidentialDecision: "returned",
      presidentialNote: opts.note ?? "Returned with objections",
    })
    .where(and(eq(bills.id, opts.billId), eq(bills.status, "passed_assembly")))
    .returning();
  if (!updated) {
    return { ok: false as const, error: "Bill no longer awaiting presidential review" };
  }
  return { ok: true as const, bill: updated };
}

export async function npcPresidentialDecision(db: Database, billId: string) {
  const bill = (await db.select().from(bills).where(eq(bills.id, billId)).limit(1))[0];
  if (!bill) return { ok: false as const, error: "missing" };
  const presidentId = await getPresidentId(db);
  if (!presidentId) return { ok: false as const, error: "No president in office" };
  const pol = (await db.select().from(politicians).where(eq(politicians.id, presidentId)).limit(1))[0];
  if (!pol) return { ok: false as const, error: "President record missing" };
  if (!pol.isNpc) {
    return {
      ok: false as const,
      error: "NPC presidential decision refused — sitting President is human-controlled",
    };
  }

  // Evaluate against the latest immutable bill version provisions when available
  const ver = await db
    .select()
    .from(billVersions)
    .where(eq(billVersions.billId, billId))
    .orderBy(desc(billVersions.version))
    .limit(1);
  const provisions = ((ver[0]?.provisions ?? bill.provisions) ?? []) as PolicyProvision[];
  const { resolvePoliticianIdeology, legislativeIdeologyAxes } = await import(
    "./ideology-resolution"
  );
  const resolved = await resolvePoliticianIdeology(db, presidentId);
  const ideology = legislativeIdeologyAxes(resolved) as Record<string, number>;
  const choice = npcEvaluateProvisions({
    ideology,
    provisions,
    partyShort: null,
  });
  return presidentialReview(db, {
    billId,
    actorPoliticianId: null,
    decision: choice === "no" ? "return" : "sign",
    note: choice === "no" ? "Returned with objections" : "Signed by the President",
    allowNpc: true,
  });
}

export async function resolveDueLegislativeVotes(db: Database) {
  const [wsClock] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { resolveSimulationNow } = await import("@lorsain/sim-core");
  const now = resolveSimulationNow(wsClock?.metadata);
  const due = await db
    .select({ id: legislativeVotes.id })
    .from(legislativeVotes)
    .where(and(eq(legislativeVotes.status, "open"), lt(legislativeVotes.closesAt, now)))
    .limit(20);
  let n = 0;
  for (const v of due) {
    const r = await resolveLegislativeVote(db, v.id);
    if (r.ok) n += 1;
  }
  return n;
}

export async function ensureDefaultCommittees(db: Database) {
  const defaults = [
    { name: "Committee on Finance and Economy", shortName: "Finance" },
    { name: "Committee on Justice and Constitution", shortName: "Justice" },
    { name: "Committee on Social Policy", shortName: "Social" },
    { name: "Committee on Foreign Affairs", shortName: "Foreign" },
  ];
  for (const c of defaults) {
    await db.insert(committees).values(c).onConflictDoNothing();
  }
}

export async function postDebateMessage(
  db: Database,
  opts: { billId: string; authorId: string; body: string; replyToId?: string },
) {
  if (!opts.body.trim()) return { ok: false as const, error: "Empty message" };
  const [row] = await db
    .insert(billDebateMessages)
    .values({
      billId: opts.billId,
      authorId: opts.authorId,
      body: opts.body.trim(),
      replyToId: opts.replyToId ?? null,
    })
    .returning();
  return { ok: true as const, message: row! };
}

export async function issueWhip(
  db: Database,
  opts: {
    voteId: string;
    partyId: string;
    issuedBy: string;
    recommendation: "yes" | "no" | "abstain" | "free";
    note?: string;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "whip_instruction");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const mem = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.issuedBy),
        eq(partyMemberships.partyId, opts.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem[0] || !["leader", "whip", "floor_leader"].includes(mem[0].role)) {
    return { ok: false as const, error: "Not authorized to issue whip instructions" };
  }
  const [row] = await db
    .insert(whipInstructions)
    .values({
      voteId: opts.voteId,
      partyId: opts.partyId,
      issuedBy: opts.issuedBy,
      recommendation: opts.recommendation,
      note: opts.note ?? null,
    })
    .returning();
  return { ok: true as const, instruction: row! };
}

export async function proposeAmendment(
  db: Database,
  opts: {
    billId: string;
    sponsorId: string;
    title: string;
    bodyDelta?: string;
    provisionsDelta?: PolicyProvision[];
  },
) {
  if (!(await isSittingMember(db, opts.sponsorId))) {
    return { ok: false as const, error: "Only sitting members may propose amendments" };
  }
  const validated = validateProvisions(opts.provisionsDelta ?? []);
  if (!validated.ok) return validated;
  const constitutionality = await rejectIfConstitutionallyUnavailable(db, validated.provisions);
  if (!constitutionality.ok) return { ok: false as const, error: constitutionality.error };
  const [row] = await db
    .insert(billAmendments)
    .values({
      billId: opts.billId,
      sponsorId: opts.sponsorId,
      title: opts.title,
      bodyDelta: opts.bodyDelta ?? null,
      provisionsDelta: validated.provisions,
    })
    .returning();
  return { ok: true as const, amendment: row! };
}
