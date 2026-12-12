/**
 * Constitutional amendment propose → Assembly 2/3 → 13/21 provincial ratifications → apply patches.
 * Founding Art XII: every amendment needs both Assembly supermajority and thirteen provinces.
 */
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Database } from "../index";
import {
  assemblySeats,
  constituencies,
  institutionalBallots,
  institutionalVotes,
  officeHolders,
  offices,
  politicians,
  worldState,
} from "../schema";
import {
  AMENDMENT_SUBJECTS,
  findAmendmentAlternative,
  type AmendmentAlternativeSummary,
} from "@lorsain/content/constitution/amendments";
import {
  amendmentThresholds,
  emptyConstitutionalOrder,
  type ConstitutionalOrderState,
} from "@lorsain/content/constitution/order";
import { CANON_PROVINCES, getProvince } from "@lorsain/content/geography";
import { CONSTITUTIONAL_OVERRIDE_THRESHOLD, ASSEMBLY_AUTHORIZED_SEATS } from "@lorsain/content/thresholds";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { readMeta, updateWorldMetadata } from "./world-metadata";

export const PROVINCIAL_ASSEMBLIES = 21;
export const FOUNDING_PROVINCES_REQUIRED = 13;

const PROVINCE_IDS = CANON_PROVINCES.map((p) => p.id) as readonly string[];

async function isSittingMember(db: Database, politicianId: string): Promise<boolean> {
  const seat = await db
    .select({ id: assemblySeats.id })
    .from(assemblySeats)
    .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)))
    .limit(1);
  return Boolean(seat[0]);
}

export type ProvincialVoteRecord = {
  provinceId: string;
  approve: boolean;
  decidedBy: string;
  decidedAt: string;
  mode: "provincial_assembly" | "provincial_assembly_npc";
  yesCount?: number;
  noCount?: number;
  abstainCount?: number;
  administeredBy?: string | null;
};

export type ConstitutionalProposal = {
  id: string;
  subjectId: string;
  alternativeId: string;
  sponsorId: string;
  status: "proposed" | "assembly_voting" | "pending_provincial" | "ratified" | "failed";
  voteId?: string | null;
  createdAt: string;
  title: string;
  clauseText: string;
  targetClauseId: string;
  articleId: string;
  sectionId: string;
  requiresProvincialRatification: true;
  provincesRequired: number;
  provincialYes?: string[];
  provincialNo?: string[];
  provincialVotes?: ProvincialVoteRecord[];
  orderPatch?: Partial<ConstitutionalOrderState>;
  rulePatch?: Record<string, number>;
  metricEffects?: Record<string, number>;
};

function readOrder(meta: Record<string, unknown>): ConstitutionalOrderState {
  if (meta.constitutionalOrder && typeof meta.constitutionalOrder === "object") {
    return {
      ...emptyConstitutionalOrder(),
      ...(meta.constitutionalOrder as Partial<ConstitutionalOrderState>),
    };
  }
  return emptyConstitutionalOrder();
}

function readProposals(meta: Record<string, unknown>): ConstitutionalProposal[] {
  return Array.isArray(meta.constitutionalProposals)
    ? (meta.constitutionalProposals as ConstitutionalProposal[])
    : [];
}

function readRulePatches(meta: Record<string, unknown>): Record<string, number> {
  return meta.constitutionalRules && typeof meta.constitutionalRules === "object"
    ? { ...(meta.constitutionalRules as Record<string, number>) }
    : {};
}

/** Live institutional numbers derived from founding config + ratified rule patches. */
export function resolveConstitutionalRules(meta: Record<string, unknown>) {
  const rules = readRulePatches(meta);
  return {
    presidentialTermYears: rules.presidential_term_years ?? WORLD_CONFIG.simulation.presidentialTermYears,
    presidentialTermLimit: rules.presidential_term_limit ?? 2,
    assemblyTermYears: rules.assembly_term_years ?? 5,
    assemblySeats: rules.assembly_seats ?? ASSEMBLY_AUTHORIZED_SEATS,
    courtTermYears: rules.court_term_years ?? 12,
    vetoOverrideFraction: rules.veto_override_fraction ?? 2 / 3,
  };
}

export async function getConstitutionalState(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  const meta = readMeta(ws?.metadata);
  return {
    order: readOrder(meta),
    rules: resolveConstitutionalRules(meta),
    proposals: readProposals(meta),
    ratified: Array.isArray(meta.ratifiedConstitutionalAmendments)
      ? meta.ratifiedConstitutionalAmendments
      : [],
    clauseRecord: Array.isArray(meta.constitutionalClauseRecord)
      ? meta.constitutionalClauseRecord
      : [],
    clauseTexts:
      meta.constitutionalOrder &&
      typeof meta.constitutionalOrder === "object" &&
      (meta.constitutionalOrder as ConstitutionalOrderState).clauseTexts
        ? (meta.constitutionalOrder as ConstitutionalOrderState).clauseTexts
        : {},
    subjects: AMENDMENT_SUBJECTS,
    provincesRequired: FOUNDING_PROVINCES_REQUIRED,
    assemblyThreshold: CONSTITUTIONAL_OVERRIDE_THRESHOLD,
  };
}

export async function proposeConstitutionalAmendment(
  db: Database,
  opts: {
    sponsorId: string;
    subjectId: string;
    alternativeId: string;
    openHours?: number;
  },
) {
  if (!(await isSittingMember(db, opts.sponsorId))) {
    return { ok: false as const, error: "Only sitting Assembly members may propose amendments" };
  }
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "propose_constitutional_amendment");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const found = findAmendmentAlternative(opts.subjectId, opts.alternativeId);
  if (!found) return { ok: false as const, error: "Unknown amendment subject or alternative" };
  if (found.alternative.isFounding) {
    return { ok: false as const, error: "Cannot propose the founding alternative as an amendment" };
  }
  if (!found.alternative.selectable) {
    return {
      ok: false as const,
      error:
        found.alternative.unavailableReason ??
        "This alternative is not available because its effects are not enforced.",
    };
  }
  if (!found.subject.clauseValid) {
    return {
      ok: false as const,
      error: found.subject.clauseValidationNote ?? "Target clause is not in the Constitution.",
    };
  }

  const [ws] = await db.select().from(worldState).limit(1);
  const meta = readMeta(ws?.metadata);
  const order = readOrder(meta);
  const thresholds = amendmentThresholds(order, false);
  // Founding Art XII path: never drop below 13 provinces / 2/3 while process is founding.
  const provincesRequired =
    order.amendmentProcess === "assembly_two_thirds_plus_13_provinces" ||
    order.amendmentProcess === emptyConstitutionalOrder().amendmentProcess
      ? FOUNDING_PROVINCES_REQUIRED
      : Math.max(thresholds.provincesRequired, 0);
  if (thresholds.referendumRequired) {
    return {
      ok: false as const,
      error: "The current amendment process requires a national referendum, which is not available yet.",
    };
  }
  if (provincesRequired < FOUNDING_PROVINCES_REQUIRED && order.amendmentProcess === "assembly_two_thirds_plus_13_provinces") {
    // defensive
  }

  const hours = opts.openHours ?? WORLD_CONFIG.institutions.openVoteWindowRealHours;
  const opens = new Date();
  const closes = new Date(opens.getTime() + hours * 3_600_000);
  const proposalId = randomUUID();
  const alt = found.alternative;

  const proposal: ConstitutionalProposal = {
    id: proposalId,
    subjectId: opts.subjectId,
    alternativeId: opts.alternativeId,
    sponsorId: opts.sponsorId,
    status: "assembly_voting",
    createdAt: new Date().toISOString(),
    title: `${found.subject.subject}: ${alt.label}`,
    clauseText: alt.proposedClauseText,
    targetClauseId: found.subject.targetClauseId,
    articleId: found.subject.articleId,
    sectionId: found.subject.sectionId,
    requiresProvincialRatification: true,
    provincesRequired:
      provincesRequired > 0 ? provincesRequired : FOUNDING_PROVINCES_REQUIRED,
    provincialYes: [],
    provincialNo: [],
    provincialVotes: [],
    orderPatch: alt.orderPatch,
    rulePatch: alt.rulePatch as Record<string, number> | undefined,
    metricEffects: alt.metricEffects as Record<string, number> | undefined,
  };

  // Always require provincial ratification under Art XII founding standard.
  if (proposal.provincesRequired < 1) {
    proposal.provincesRequired = FOUNDING_PROVINCES_REQUIRED;
  }

  return db.transaction(async (tx) => {
    const [vote] = await tx
      .insert(institutionalVotes)
      .values({
        purpose: "constitutional_amendment",
        subjectId: proposalId,
        thresholdKind: "constitutional_override",
        status: "open",
        opensAt: opens,
        closesAt: closes,
        metadata: {
          subjectId: opts.subjectId,
          alternativeId: opts.alternativeId,
          proposalId,
          title: proposal.title,
          provincesRequired: proposal.provincesRequired,
        },
      })
      .returning();

    proposal.voteId = vote!.id;

    const rows = await tx.select().from(worldState).limit(1);
    if (!rows[0]) return { ok: false as const, error: "World not initialized" };
    const m = readMeta(rows[0].metadata);
    if (!m.constitutionalOrder) m.constitutionalOrder = emptyConstitutionalOrder();
    const proposals = readProposals(m);
    proposals.push(proposal);
    await tx
      .update(worldState)
      .set({ metadata: { ...m, constitutionalProposals: proposals } })
      .where(eq(worldState.id, rows[0].id));

    return { ok: true as const, proposal, voteId: vote!.id };
  });
}

/** Apply Assembly outcome — always moves to provincial ratification on pass. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function applyConstitutionalAssemblyOutcome(
  tx: any,
  opts: { proposalId: string; passed: boolean },
) {
  const [ws] = await tx.select().from(worldState).limit(1);
  if (!ws) return;
  const meta = readMeta(ws.metadata);
  const proposals = readProposals(meta);
  const idx = proposals.findIndex((p) => p.id === opts.proposalId);
  if (idx < 0) return;
  const proposal = { ...proposals[idx]! };

  if (!opts.passed) {
    proposal.status = "failed";
    proposals[idx] = proposal;
    await tx
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));
    return;
  }

  const order = readOrder(meta);
  const thresholds = amendmentThresholds(order, false);
  // Founding Art XII always demands thirteen provinces until the amendment process itself changes.
  const provincesRequired =
    order.amendmentProcess === "assembly_two_thirds_plus_13_provinces" ||
    order.amendmentProcess === emptyConstitutionalOrder().amendmentProcess
      ? FOUNDING_PROVINCES_REQUIRED
      : Math.max(thresholds.provincesRequired, 0);

  if (thresholds.referendumRequired) {
    proposal.status = "failed";
    proposals[idx] = proposal;
    await tx
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));
    return;
  }

  if (provincesRequired > 0) {
    proposal.status = "pending_provincial";
    proposal.requiresProvincialRatification = true;
    proposal.provincesRequired = provincesRequired;
    proposals[idx] = proposal;
    await tx
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));
    return;
  }

  const applied = applyRatifiedProposal(meta, { ...proposal, provincesRequired: 0 });
  await tx.update(worldState).set({ metadata: applied }).where(eq(worldState.id, ws.id));
}

export async function resolveConstitutionalAmendmentVote(db: Database, voteId: string) {
  const { resolveInstitutionalVote } = await import("./executive-authoritative");
  return resolveInstitutionalVote(db, voteId);
}

async function politiciansHoldingGovernorOffice(db: Database): Promise<Set<string>> {
  const rows = await db
    .select({ politicianId: officeHolders.politicianId })
    .from(officeHolders)
    .innerJoin(offices, eq(officeHolders.officeId, offices.id))
    .where(and(eq(offices.officeType, "governor"), isNull(officeHolders.vacatedAt)));
  return new Set(rows.map((r) => r.politicianId));
}

async function pickUniqueGovernorCandidate(
  db: Database,
  provinceId: string,
  reserved: Set<string>,
): Promise<string | null> {
  // Prefer NPCs whose home constituency sits in this province and who hold no other governorship.
  const geographicallyEligible = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
    })
    .from(politicians)
    .innerJoin(constituencies, eq(politicians.homeConstituencyId, constituencies.id))
    .where(
      and(
        eq(politicians.isNpc, true),
        eq(politicians.activityStatus, "active"),
        eq(constituencies.pluralityProvinceId, provinceId),
        sql`${politicians.fullName} not ilike 'Governor %'`,
      ),
    )
    .limit(40);

  for (const row of geographicallyEligible) {
    if (reserved.has(row.id)) continue;
    if (/^Governor\s+P\d+/i.test(row.fullName) || /^Governor\s+FDV/i.test(row.fullName)) continue;
    reserved.add(row.id);
    return row.id;
  }

  // Fall back to any active NPC not already governing, with a real personal name.
  const pool = await db
    .select({ id: politicians.id, fullName: politicians.fullName })
    .from(politicians)
    .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "active")))
    .limit(200);
  for (const row of pool) {
    if (reserved.has(row.id)) continue;
    if (/^Governor\s+/i.test(row.fullName)) continue;
    reserved.add(row.id);
    return row.id;
  }
  return null;
}

/**
 * Ensure 21 provincial governor offices exist with unique, geographically eligible holders.
 * Does not invent "Governor P01" placeholder people. Vacates duplicate same-person holdings.
 */
export async function ensureProvincialGovernors(db: Database) {
  const existing = await db.select().from(offices).where(eq(offices.officeType, "governor"));
  const byJurisdiction = new Map(existing.map((o) => [o.jurisdiction, o]));
  const reserved = await politiciansHoldingGovernorOffice(db);

  // Break duplicate governorships: keep the earliest assumption, vacate the rest.
  const activeHolds = await db
    .select({
      id: officeHolders.id,
      politicianId: officeHolders.politicianId,
      officeId: officeHolders.officeId,
      assumedAt: officeHolders.assumedAt,
      jurisdiction: offices.jurisdiction,
    })
    .from(officeHolders)
    .innerJoin(offices, eq(officeHolders.officeId, offices.id))
    .where(and(eq(offices.officeType, "governor"), isNull(officeHolders.vacatedAt)))
    .orderBy(asc(officeHolders.assumedAt));
  const seenPol = new Set<string>();
  for (const hold of activeHolds) {
    if (seenPol.has(hold.politicianId)) {
      await db
        .update(officeHolders)
        .set({ vacatedAt: new Date() })
        .where(eq(officeHolders.id, hold.id));
      continue;
    }
    seenPol.add(hold.politicianId);
  }
  const reservedFresh = await politiciansHoldingGovernorOffice(db);

  for (const provinceId of PROVINCE_IDS) {
    const province = getProvince(provinceId);
    const officeName = province ? `Governor of ${province.name}` : `Governor of province ${provinceId}`;
    let office = byJurisdiction.get(provinceId);
    if (!office) {
      const [created] = await db
        .insert(offices)
        .values({
          name: officeName,
          officeType: "governor",
          jurisdiction: provinceId,
          districtCode: provinceId,
          isElected: true,
          termLengthMonths: 60,
        })
        .returning();
      office = created!;
    } else if (office.name !== officeName && /^Governor of P\d+|^Governor of FDV/i.test(office.name)) {
      await db.update(offices).set({ name: officeName }).where(eq(offices.id, office.id));
    }

    const hold = await db
      .select({
        id: officeHolders.id,
        politicianId: officeHolders.politicianId,
        fullName: politicians.fullName,
      })
      .from(officeHolders)
      .innerJoin(politicians, eq(officeHolders.politicianId, politicians.id))
      .where(and(eq(officeHolders.officeId, office.id), isNull(officeHolders.vacatedAt)))
      .limit(1);

    if (hold[0]) {
      // Replace invented placeholder governors with a real NPC when available.
      if (/^Governor\s+(P\d+|FDV)\b/i.test(hold[0].fullName)) {
        const replacement = await pickUniqueGovernorCandidate(db, provinceId, reservedFresh);
        if (replacement && replacement !== hold[0].politicianId) {
          await db
            .update(officeHolders)
            .set({ vacatedAt: new Date() })
            .where(eq(officeHolders.id, hold[0].id));
          await db.insert(officeHolders).values({
            politicianId: replacement,
            officeId: office.id,
            assumedAt: new Date(),
            assumptionReason: "provincial_office_seed",
          });
          reservedFresh.add(replacement);
        }
      } else {
        reservedFresh.add(hold[0].politicianId);
      }
      continue;
    }

    const npcId = await pickUniqueGovernorCandidate(db, provinceId, reservedFresh);
    if (!npcId) continue;
    await db.insert(officeHolders).values({
      politicianId: npcId,
      officeId: office.id,
      assumedAt: new Date(),
      assumptionReason: "provincial_office_seed",
    });
  }
  return { provinces: PROVINCE_IDS.length };
}

async function assertGovernorOfProvince(
  db: Database,
  politicianId: string,
  provinceId: string,
): Promise<{ ok: true; officeId: string } | { ok: false; error: string }> {
  if (!PROVINCE_IDS.includes(provinceId)) {
    return { ok: false, error: "Unknown provincial assembly" };
  }
  const office = await db
    .select()
    .from(offices)
    .where(and(eq(offices.officeType, "governor"), eq(offices.jurisdiction, provinceId)))
    .limit(1);
  if (!office[0]) {
    return { ok: false, error: "Provincial office is not established" };
  }
  const hold = await db
    .select()
    .from(officeHolders)
    .where(
      and(
        eq(officeHolders.officeId, office[0].id),
        eq(officeHolders.politicianId, politicianId),
        isNull(officeHolders.vacatedAt),
      ),
    )
    .limit(1);
  if (!hold[0]) {
    return {
      ok: false,
      error: "Only the sitting provincial governor may administer this Provincial Assembly's recorded decision",
    };
  }
  return { ok: true, officeId: office[0].id };
}

function scoreProposalForIdeology(
  proposal: ConstitutionalProposal,
  ideology: Record<string, number>,
): number {
  let score = 0;
  const patch = proposal.orderPatch ?? {};
  if (patch.provincialCompetence === "strong_devolution" || patch.provincialCompetence === "enumerated_provincial") {
    score += 0.45;
  }
  if (patch.provincialCompetence === "national_supremacy") score -= 0.5;
  if (patch.civilLiberties === "security_qualified_liberties") score += (ideology.authority ?? 0) * 0.4;
  if (patch.civilLiberties === "broad_democratic_liberties" || patch.civilLiberties === "standard_charter") {
    score += (ideology.social ?? 0) * 0.25;
  }
  if (patch.partySystem === "single_legal_party") score -= 0.55 + (ideology.social ?? 0) * 0.2;
  if (patch.executiveAuthority === "strengthened_executive") score += (ideology.authority ?? 0) * 0.3;
  if (patch.amendmentProcess === "assembly_three_fifths_plus_11_provinces") score += 0.05;
  score -= 0.04; // mild continuity bias
  score += (ideology.economic ?? 0) * 0.05;
  return score;
}

/**
 * Simulate a Provincial Assembly decision from the province's National Assembly
 * seat-holders (political composition proxy) and their ideologies / party ties.
 */
export async function simulateProvincialAssemblyDecision(
  db: Database,
  provinceId: string,
  proposal: ConstitutionalProposal,
): Promise<{ approve: boolean; yes: number; no: number; abstain: number }> {
  const members = await db
    .select({
      politicianId: assemblySeats.politicianId,
      traits: politicians.npcTraits,
      isNpc: politicians.isNpc,
    })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .innerJoin(constituencies, eq(assemblySeats.constituencyId, constituencies.id))
    .where(
      and(
        isNull(assemblySeats.vacatedAt),
        eq(constituencies.pluralityProvinceId, provinceId),
        sql`${assemblySeats.politicianId} is not null`,
      ),
    );

  let yes = 0;
  let no = 0;
  let abstain = 0;

  if (members.length === 0) {
    // Sparse province: fall back to governor ideology as one institutional vote among a synthetic chamber.
    const office = await db
      .select()
      .from(offices)
      .where(and(eq(offices.officeType, "governor"), eq(offices.jurisdiction, provinceId)))
      .limit(1);
    if (office[0]) {
      const hold = await db
        .select({ traits: politicians.npcTraits })
        .from(officeHolders)
        .innerJoin(politicians, eq(officeHolders.politicianId, politicians.id))
        .where(and(eq(officeHolders.officeId, office[0].id), isNull(officeHolders.vacatedAt)))
        .limit(1);
      const traits = (hold[0]?.traits ?? {}) as { ideology?: Record<string, number> };
      const score = scoreProposalForIdeology(proposal, traits.ideology ?? {});
      return score >= 0
        ? { approve: true, yes: 8, no: 5, abstain: 2 }
        : { approve: false, yes: 5, no: 8, abstain: 2 };
    }
    return { approve: false, yes: 0, no: 1, abstain: 0 };
  }

  for (const m of members) {
    const traits = (m.traits ?? {}) as { ideology?: Record<string, number> };
    const ideology = traits.ideology ?? {};
    const score = scoreProposalForIdeology(proposal, ideology);
    if (score > 0.08) yes += 1;
    else if (score < -0.08) no += 1;
    else abstain += 1;
  }

  return { approve: yes > no, yes, no, abstain };
}

/**
 * Commit one Provincial Assembly consent outcome after a simulated tally.
 * Governors may administer the recording but cannot substitute a personal vote.
 */
export async function commitProvincialAssemblyDecision(
  db: Database,
  opts: {
    proposalId: string;
    provinceId: string;
    approve: boolean;
    yesCount: number;
    noCount: number;
    abstainCount: number;
    decidedBy: string;
    administeredBy?: string | null;
    mode: ProvincialVoteRecord["mode"];
  },
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from world_state limit 1 for update`);
    const [ws] = await tx.select().from(worldState).limit(1);
    if (!ws) return { ok: false as const, error: "World missing" };
    const meta = readMeta(ws.metadata);
    const proposals = readProposals(meta);
    const idx = proposals.findIndex((p) => p.id === opts.proposalId);
    if (idx < 0) return { ok: false as const, error: "Proposal not found" };
    const proposal = { ...proposals[idx]! };
    if (proposal.status !== "pending_provincial") {
      return { ok: false as const, error: "Proposal is not awaiting provincial ratification" };
    }

    const history = [...(proposal.provincialVotes ?? [])];
    if (history.some((v) => v.provinceId === opts.provinceId)) {
      return { ok: false as const, error: "This Provincial Assembly has already recorded its decision" };
    }

    const record: ProvincialVoteRecord = {
      provinceId: opts.provinceId,
      approve: opts.approve,
      decidedBy: opts.decidedBy,
      decidedAt: new Date().toISOString(),
      mode: opts.mode,
      yesCount: opts.yesCount,
      noCount: opts.noCount,
      abstainCount: opts.abstainCount,
      administeredBy: opts.administeredBy ?? null,
    };
    history.push(record);
    proposal.provincialVotes = history;
    proposal.provincialYes = history.filter((v) => v.approve).map((v) => v.provinceId);
    proposal.provincialNo = history.filter((v) => !v.approve).map((v) => v.provinceId);

    const needed = proposal.provincesRequired || FOUNDING_PROVINCES_REQUIRED;
    const yes = proposal.provincialYes.length;
    const no = proposal.provincialNo.length;

    if (yes >= needed) {
      const applied = applyRatifiedProposal(meta, proposal);
      await tx.update(worldState).set({ metadata: applied }).where(eq(worldState.id, ws.id));
      return {
        ok: true as const,
        ratified: true,
        proposal: { ...proposal, status: "ratified" as const },
      };
    }
    if (no > PROVINCIAL_ASSEMBLIES - needed) {
      proposal.status = "failed";
      proposals[idx] = proposal;
      await tx
        .update(worldState)
        .set({ metadata: { ...meta, constitutionalProposals: proposals } })
        .where(eq(worldState.id, ws.id));
      return { ok: true as const, ratified: false, proposal };
    }

    proposals[idx] = proposal;
    await tx
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));
    return { ok: true as const, ratified: false, proposal };
  });
}

/**
 * Administer Provincial Assembly ratification for one province.
 * Outcome is always a simulated assembly tally - never the governor's personal vote.
 */
export async function castProvincialRatification(
  db: Database,
  opts: {
    proposalId: string;
    provinceId: string;
    actorPoliticianId: string;
    /** System path may proceed without a human governor actor. */
    allowNpcProcess?: boolean;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "provincial_ratify");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };

  if (!opts.allowNpcProcess) {
    const auth = await assertGovernorOfProvince(db, opts.actorPoliticianId, opts.provinceId);
    if (!auth.ok) return { ok: false as const, error: auth.error };
    const [pol] = await db
      .select({ isNpc: politicians.isNpc })
      .from(politicians)
      .where(eq(politicians.id, opts.actorPoliticianId))
      .limit(1);
    if (pol?.isNpc) {
      return {
        ok: false as const,
        error: "NPC provincial decisions run through the Provincial Assembly simulation",
      };
    }
  }

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, error: "World missing" };
  const proposal = readProposals(readMeta(ws.metadata)).find((p) => p.id === opts.proposalId);
  if (!proposal) return { ok: false as const, error: "Proposal not found" };
  if (proposal.status !== "pending_provincial") {
    return { ok: false as const, error: "Proposal is not awaiting provincial ratification" };
  }

  const tally = await simulateProvincialAssemblyDecision(db, opts.provinceId, proposal);
  return commitProvincialAssemblyDecision(db, {
    proposalId: opts.proposalId,
    provinceId: opts.provinceId,
    approve: tally.approve,
    yesCount: tally.yes,
    noCount: tally.no,
    abstainCount: tally.abstain,
    decidedBy: `provincial_assembly:${opts.provinceId}`,
    administeredBy: opts.allowNpcProcess ? null : opts.actorPoliticianId,
    mode: opts.allowNpcProcess ? "provincial_assembly_npc" : "provincial_assembly",
  });
}

/** Resolve pending provincial ratifications via Provincial Assembly simulation. */
export async function processNpcProvincialRatifications(db: Database) {
  await ensureProvincialGovernors(db);
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { decided: 0 };
  const meta = readMeta(ws.metadata);
  const pending = readProposals(meta).filter((p) => p.status === "pending_provincial");
  let decided = 0;

  for (const proposal of pending) {
    const already = new Set((proposal.provincialVotes ?? []).map((v) => v.provinceId));
    for (const provinceId of PROVINCE_IDS) {
      if (already.has(provinceId)) continue;
      const result = await castProvincialRatification(db, {
        proposalId: proposal.id,
        provinceId,
        actorPoliticianId: "system",
        allowNpcProcess: true,
      });
      if (result.ok) decided += 1;
      if (result.ok && (result.ratified || result.proposal.status === "failed")) break;
    }
  }
  return { decided };
}

function applyRatifiedProposal(
  meta: Record<string, unknown>,
  proposal: ConstitutionalProposal,
): Record<string, unknown> {
  const order = readOrder(meta);
  const priorText = order.clauseTexts[proposal.targetClauseId] ?? null;
  const nextOrder: ConstitutionalOrderState = {
    ...order,
    ...(proposal.orderPatch ?? {}),
    clauseTexts: {
      ...order.clauseTexts,
      [proposal.targetClauseId]: proposal.clauseText,
    },
    lastAmendedDate: new Date().toISOString().slice(0, 10),
  };
  if (proposal.metricEffects) {
    const metrics = { ...(order.orderMetrics ?? {}) };
    for (const [k, v] of Object.entries(proposal.metricEffects)) {
      metrics[k as keyof typeof metrics] = Number(metrics[k as keyof typeof metrics] ?? 0) + Number(v);
    }
    nextOrder.orderMetrics = metrics;
  }

  const rules = { ...readRulePatches(meta), ...(proposal.rulePatch ?? {}) };
  const proposals = readProposals(meta).map((p) =>
    p.id === proposal.id ? { ...p, status: "ratified" as const } : p,
  );
  const ratified = Array.isArray(meta.ratifiedConstitutionalAmendments)
    ? [...(meta.ratifiedConstitutionalAmendments as unknown[])]
    : [];
  ratified.push({
    proposalId: proposal.id,
    subjectId: proposal.subjectId,
    alternativeId: proposal.alternativeId,
    title: proposal.title,
    targetClauseId: proposal.targetClauseId,
    ratifiedAt: new Date().toISOString(),
    orderPatch: proposal.orderPatch ?? {},
    rulePatch: proposal.rulePatch ?? {},
  });
  const clauseRecord = Array.isArray(meta.constitutionalClauseRecord)
    ? [...(meta.constitutionalClauseRecord as unknown[])]
    : [];
  clauseRecord.push({
    clauseId: proposal.targetClauseId,
    previousText: priorText,
    newText: proposal.clauseText,
    proposalId: proposal.id,
    ratifiedAt: new Date().toISOString(),
  });

  return {
    ...meta,
    constitutionalOrder: nextOrder,
    constitutionalRules: rules,
    constitutionalProposals: proposals,
    ratifiedConstitutionalAmendments: ratified,
    constitutionalClauseRecord: clauseRecord,
  };
}

/**
 * Resolve due constitutional Assembly votes without fabricating ballots.
 * NPC ballots come only from applyNpcInstitutionalBallots (ideology-aware).
 */
export async function resolveDueConstitutionalVotes(db: Database) {
  const { resolveInstitutionalVote } = await import("./executive-authoritative");
  const now = new Date();
  const open = await db
    .select()
    .from(institutionalVotes)
    .where(
      and(
        eq(institutionalVotes.purpose, "constitutional_amendment"),
        eq(institutionalVotes.status, "open"),
      ),
    );
  let resolved = 0;
  for (const vote of open) {
    if (vote.closesAt.getTime() > now.getTime()) continue;
    await resolveInstitutionalVote(db, vote.id);
    resolved += 1;
  }
  const provincial = await processNpcProvincialRatifications(db);
  return { resolved, provincialDecided: provincial.decided };
}
