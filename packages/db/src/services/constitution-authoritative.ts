/**
 * Constitutional amendment propose → Assembly vote → optional provincial ratification → order patch.
 */
import { and, eq, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Database } from "../index";
import {
  assemblySeats,
  institutionalBallots,
  institutionalVotes,
  politicians,
  worldState,
} from "../schema";
import {
  AMENDMENT_SUBJECTS,
  findAmendmentAlternative,
} from "@lorsain/content/constitution/amendments";
import {
  FOUNDING_CONSTITUTIONAL_ORDER,
  type ConstitutionalOrderState,
} from "@lorsain/content/legislature";
import { CONSTITUTIONAL_OVERRIDE_THRESHOLD } from "@lorsain/content/thresholds";
import { WORLD_CONFIG } from "@lorsain/content/world-config";

async function isSittingMember(db: Database, politicianId: string): Promise<boolean> {
  const seat = await db
    .select({ id: assemblySeats.id })
    .from(assemblySeats)
    .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)))
    .limit(1);
  return Boolean(seat[0]);
}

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
  requiresProvincialRatification: boolean;
  provincialYes?: string[];
  provincialNo?: string[];
  orderPatch?: Partial<ConstitutionalOrderState>;
};

function readMeta(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
}

function readOrder(meta: Record<string, unknown>): ConstitutionalOrderState {
  if (meta.constitutionalOrder && typeof meta.constitutionalOrder === "object") {
    return {
      ...FOUNDING_CONSTITUTIONAL_ORDER,
      ...(meta.constitutionalOrder as Partial<ConstitutionalOrderState>),
    };
  }
  return { ...FOUNDING_CONSTITUTIONAL_ORDER };
}

function readProposals(meta: Record<string, unknown>): ConstitutionalProposal[] {
  return Array.isArray(meta.constitutionalProposals)
    ? (meta.constitutionalProposals as ConstitutionalProposal[])
    : [];
}

export async function getConstitutionalState(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  const meta = readMeta(ws?.metadata);
  return {
    order: readOrder(meta),
    proposals: readProposals(meta),
    ratified: Array.isArray(meta.ratifiedConstitutionalAmendments)
      ? meta.ratifiedConstitutionalAmendments
      : [],
    subjects: AMENDMENT_SUBJECTS,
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
  const found = findAmendmentAlternative(opts.subjectId, opts.alternativeId);
  if (!found) return { ok: false as const, error: "Unknown amendment subject or alternative" };
  if (found.alternative.isFounding) {
    return { ok: false as const, error: "Cannot propose the founding alternative as an amendment" };
  }

  const hours = opts.openHours ?? WORLD_CONFIG.institutions.openVoteWindowRealHours;
  const opens = new Date();
  const closes = new Date(opens.getTime() + hours * 3_600_000);
  const proposalId = randomUUID();

  const proposal: ConstitutionalProposal = {
    id: proposalId,
    subjectId: opts.subjectId,
    alternativeId: opts.alternativeId,
    sponsorId: opts.sponsorId,
    status: "assembly_voting",
    createdAt: new Date().toISOString(),
    title: `${found.subject.subject}: ${found.alternative.label}`,
    clauseText: found.alternative.proposedClauseText,
    requiresProvincialRatification: Boolean(found.alternative.requiresProvincialRatification),
    provincialYes: [],
    provincialNo: [],
    orderPatch: found.alternative.orderPatch,
  };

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
        },
      })
      .returning();

    proposal.voteId = vote!.id;

    const [ws] = await tx.select().from(worldState).limit(1);
    if (!ws) return { ok: false as const, error: "World not initialized" };
    const meta = readMeta(ws.metadata);
    const proposals = readProposals(meta);
    proposals.push(proposal);
    if (!meta.constitutionalOrder) {
      meta.constitutionalOrder = { ...FOUNDING_CONSTITUTIONAL_ORDER };
    }
    await tx
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));

    return { ok: true as const, proposal, voteId: vote!.id };
  });
}

/** Apply Assembly outcome for a constitutional proposal (called from resolveInstitutionalVote). */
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

  if (proposal.requiresProvincialRatification) {
    proposal.status = "pending_provincial";
    proposals[idx] = proposal;
    await tx
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));
    return;
  }

  const applied = applyRatifiedProposal(meta, proposal);
  await tx.update(worldState).set({ metadata: applied }).where(eq(worldState.id, ws.id));
}

export async function resolveConstitutionalAmendmentVote(db: Database, voteId: string) {
  const { resolveInstitutionalVote } = await import("./executive-authoritative");
  return resolveInstitutionalVote(db, voteId);
}

/** Record a provincial consent vote for a pending amendment (majority of provinces). */
export async function castProvincialRatification(
  db: Database,
  opts: { proposalId: string; provinceId: string; approve: boolean },
) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, error: "World missing" };
  const meta = readMeta(ws.metadata);
  const proposals = readProposals(meta);
  const idx = proposals.findIndex((p) => p.id === opts.proposalId);
  if (idx < 0) return { ok: false as const, error: "Proposal not found" };
  const proposal = { ...proposals[idx]! };
  if (proposal.status !== "pending_provincial") {
    return { ok: false as const, error: "Proposal is not awaiting provincial ratification" };
  }

  const yes = new Set(proposal.provincialYes ?? []);
  const no = new Set(proposal.provincialNo ?? []);
  yes.delete(opts.provinceId);
  no.delete(opts.provinceId);
  if (opts.approve) yes.add(opts.provinceId);
  else no.add(opts.provinceId);
  proposal.provincialYes = [...yes];
  proposal.provincialNo = [...no];

  const needed = 11; // majority of 20 provinces + FD treated as 21 → majority 11
  if (yes.size >= needed) {
    const applied = applyRatifiedProposal(meta, proposal);
    await db.update(worldState).set({ metadata: applied }).where(eq(worldState.id, ws.id));
    return { ok: true as const, ratified: true, proposal: { ...proposal, status: "ratified" as const } };
  }
  if (no.size > 21 - needed) {
    proposal.status = "failed";
    proposals[idx] = proposal;
    await db
      .update(worldState)
      .set({ metadata: { ...meta, constitutionalProposals: proposals } })
      .where(eq(worldState.id, ws.id));
    return { ok: true as const, ratified: false, proposal };
  }

  proposals[idx] = proposal;
  await db
    .update(worldState)
    .set({ metadata: { ...meta, constitutionalProposals: proposals } })
    .where(eq(worldState.id, ws.id));
  return { ok: true as const, ratified: false, proposal };
}

function applyRatifiedProposal(
  meta: Record<string, unknown>,
  proposal: ConstitutionalProposal,
): Record<string, unknown> {
  const order = readOrder(meta);
  const nextOrder = { ...order, ...(proposal.orderPatch ?? {}) };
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
    ratifiedAt: new Date().toISOString(),
    orderPatch: proposal.orderPatch ?? {},
  });
  return {
    ...meta,
    constitutionalOrder: nextOrder,
    constitutionalProposals: proposals,
    ratifiedConstitutionalAmendments: ratified,
  };
}

/** Auto-resolve closed constitutional amendment votes (worker hook). */
export async function resolveDueConstitutionalVotes(db: Database) {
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
    // Seed NPC ballots lightly if empty so tests/dev can resolve.
    const ballots = await db
      .select({ id: institutionalBallots.id })
      .from(institutionalBallots)
      .where(eq(institutionalBallots.voteId, vote.id))
      .limit(1);
    if (!ballots[0]) {
      const members = await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), eq(politicians.isNpc, true)))
        .limit(CONSTITUTIONAL_OVERRIDE_THRESHOLD + 5);
      for (const m of members) {
        await db
          .insert(institutionalBallots)
          .values({ voteId: vote.id, politicianId: m.id, vote: "yes" })
          .onConflictDoNothing();
      }
    }
    await resolveConstitutionalAmendmentVote(db, vote.id);
    resolved += 1;
  }
  return { resolved };
}
