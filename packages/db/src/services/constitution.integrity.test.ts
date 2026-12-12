import { describe, expect, it, beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  assemblySeats,
  institutionalBallots,
  institutionalVotes,
  politicians,
  worldState,
} from "../schema";
import {
  castProvincialRatification,
  commitProvincialAssemblyDecision,
  ensureProvincialGovernors,
  FOUNDING_PROVINCES_REQUIRED,
  proposeConstitutionalAmendment,
  resolveDueConstitutionalVotes,
  simulateProvincialAssemblyDecision,
} from "./constitution-authoritative";
import { resolveInstitutionalVote, applyNpcInstitutionalBallots } from "./executive-authoritative";
import { CONSTITUTIONAL_OVERRIDE_THRESHOLD } from "@lorsain/content/thresholds";
import { AMENDMENT_SUBJECTS } from "@lorsain/content/constitution/amendments";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("constitutional integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
    const [ws] = await db.select().from(worldState).limit(1);
    if (ws && (ws.metadata as { paused?: boolean } | null)?.paused === true) {
      const meta = {
        ...(ws.metadata as Record<string, unknown>),
        paused: false,
        pausedAt: null,
        pauseReason: null,
        deadlineFreeze: {},
      };
      await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
    }
    await ensureProvincialGovernors(db);
  });

  it("catalogue subjects validate against the Constitution and keep Art XII provincial requirement", () => {
    expect(AMENDMENT_SUBJECTS.length).toBeGreaterThanOrEqual(12);
    expect(AMENDMENT_SUBJECTS.every((s) => s.clauseValid)).toBe(true);
    expect(FOUNDING_PROVINCES_REQUIRED).toBe(13);
    expect(CONSTITUTIONAL_OVERRIDE_THRESHOLD).toBe(280);
    const selectable = AMENDMENT_SUBJECTS.flatMap((s) =>
      s.alternatives.filter((a) => !a.isFounding && a.selectable),
    );
    expect(selectable.length).toBeGreaterThan(0);
    expect(selectable.every((a) => a.requiresProvincialRatification)).toBe(true);
    // Unenforced institutional claims must not remain selectable.
    const courtTenure = AMENDMENT_SUBJECTS.find((s) => s.id === "art8_court_term");
    if (courtTenure) {
      expect(courtTenure.alternatives.filter((a) => !a.isFounding).every((a) => !a.selectable)).toBe(
        true,
      );
    }
  });

  it("rejects unauthorized provincial ratification", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const selectable = AMENDMENT_SUBJECTS.flatMap((s) =>
      s.alternatives
        .filter((a) => !a.isFounding && a.selectable)
        .map((a) => ({ subjectId: s.id, alternativeId: a.id })),
    )[0]!;

    const proposed = await proposeConstitutionalAmendment(db, {
      sponsorId: member.id,
      subjectId: selectable.subjectId,
      alternativeId: selectable.alternativeId,
      openHours: 0.01,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const [ws] = await db.select().from(worldState).limit(1);
    const meta = { ...(ws!.metadata as Record<string, unknown>) };
    const proposals = [...((meta.constitutionalProposals as unknown[]) ?? [])] as Array<
      Record<string, unknown>
    >;
    const idx = proposals.findIndex((p) => p.id === proposed.proposal.id);
    proposals[idx] = { ...proposals[idx], status: "pending_provincial", provincesRequired: 13 };
    meta.constitutionalProposals = proposals;
    await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws!.id));

    const forged = await castProvincialRatification(db, {
      proposalId: proposed.proposal.id,
      provinceId: "P01",
      actorPoliticianId: member.id,
      allowNpcProcess: false,
    });
    expect(forged.ok).toBe(false);
    if (!forged.ok) {
      expect(forged.error).toMatch(/governor|Provincial Assembly/i);
    }
  }, 120_000);

  it("NPC institutional ballots for constitutional amendments are ideology-based, not fabricated yes sweeps", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const selectable = AMENDMENT_SUBJECTS.flatMap((s) =>
      s.alternatives
        .filter((a) => !a.isFounding && a.selectable)
        .map((a) => ({ subjectId: s.id, alternativeId: a.id })),
    )[0]!;

    const proposed = await proposeConstitutionalAmendment(db, {
      sponsorId: member.id,
      subjectId: selectable.subjectId,
      alternativeId: selectable.alternativeId,
      openHours: 0.01,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const applied = await applyNpcInstitutionalBallots(db, proposed.voteId!);
    expect(applied.applied).toBeGreaterThan(0);
    const ballots = await db
      .select()
      .from(institutionalBallots)
      .where(eq(institutionalBallots.voteId, proposed.voteId!));
    const yes = ballots.filter((b) => b.vote === "yes").length;
    const no = ballots.filter((b) => b.vote === "no").length;
    const abstain = ballots.filter((b) => b.vote === "abstain").length;
    expect(yes + no + abstain).toBe(ballots.length);
    expect(no + abstain).toBeGreaterThan(0);
  }, 180_000);

  it("resolveDueConstitutionalVotes applies ideology ballots, not a fabricated all-yes sweep", async () => {
    const [vote] = await db
      .insert(institutionalVotes)
      .values({
        purpose: "constitutional_amendment",
        subjectId: randomUUID(),
        thresholdKind: "constitutional_override",
        status: "open",
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() - 1_000),
        metadata: {
          title: "Ideology ballot fixture",
          subjectId: "art_iii_presidential_term",
          alternativeId: "security_lean",
        },
      })
      .returning();

    const before = await db
      .select()
      .from(institutionalBallots)
      .where(eq(institutionalBallots.voteId, vote!.id));
    expect(before).toHaveLength(0);

    await resolveDueConstitutionalVotes(db);

    const after = await db
      .select()
      .from(institutionalBallots)
      .where(eq(institutionalBallots.voteId, vote!.id));
    expect(after.length).toBeGreaterThan(0);
    const yes = after.filter((b) => b.vote === "yes").length;
    const no = after.filter((b) => b.vote === "no").length;
    const abstain = after.filter((b) => b.vote === "abstain").length;
    expect(no + abstain).toBeGreaterThan(0);
    expect(yes).toBeLessThan(after.length);
  }, 180_000);

  it("thirteen provincial assembly approvals ratify and update operative clause text", async () => {
    await ensureProvincialGovernors(db);
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const selectable = AMENDMENT_SUBJECTS.flatMap((s) =>
      s.alternatives
        .filter((a) => !a.isFounding && a.selectable && a.orderPatch)
        .map((a) => ({ subjectId: s.id, alternativeId: a.id, subject: s })),
    )[0]!;

    const proposed = await proposeConstitutionalAmendment(db, {
      sponsorId: member.id,
      subjectId: selectable.subjectId,
      alternativeId: selectable.alternativeId,
      openHours: 0.01,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const [ws0] = await db.select().from(worldState).limit(1);
    const meta0 = { ...(ws0!.metadata as Record<string, unknown>) };
    const proposals0 = [...((meta0.constitutionalProposals as unknown[]) ?? [])] as Array<
      Record<string, unknown>
    >;
    const idx0 = proposals0.findIndex((p) => p.id === proposed.proposal.id);
    proposals0[idx0] = {
      ...proposals0[idx0],
      status: "pending_provincial",
      provincesRequired: 13,
      provincialYes: [],
      provincialNo: [],
      provincialVotes: [],
    };
    meta0.constitutionalProposals = proposals0;
    await db.update(worldState).set({ metadata: meta0 }).where(eq(worldState.id, ws0!.id));

    const provinces = [
      "FDV",
      "P01",
      "P02",
      "P03",
      "P04",
      "P05",
      "P06",
      "P07",
      "P08",
      "P09",
      "P10",
      "P11",
      "P12",
    ];
    let last: Awaited<ReturnType<typeof commitProvincialAssemblyDecision>> | null = null;
    for (const provinceId of provinces) {
      last = await commitProvincialAssemblyDecision(db, {
        proposalId: proposed.proposal.id,
        provinceId,
        approve: true,
        yesCount: 10,
        noCount: 4,
        abstainCount: 1,
        decidedBy: `provincial_assembly:${provinceId}`,
        mode: "provincial_assembly_npc",
      });
      expect(last.ok).toBe(true);
    }
    expect(last && last.ok && "ratified" in last && last.ratified).toBe(true);

    const [ws1] = await db.select().from(worldState).limit(1);
    const meta1 = ws1!.metadata as Record<string, unknown>;
    const record = meta1.constitutionalClauseRecord as unknown[];
    expect(Array.isArray(record) && record.length > 0).toBe(true);
  }, 240_000);

  it("provincial assembly simulation returns a collective tally", async () => {
    const proposal = {
      id: "sim-test",
      subjectId: "x",
      alternativeId: "y",
      sponsorId: "z",
      status: "pending_provincial" as const,
      createdAt: new Date().toISOString(),
      title: "Test",
      clauseText: "Test clause",
      targetClauseId: "ART_IX_S1_C1",
      articleId: "ARTICLE_IX",
      sectionId: "ARTICLE_IX_SECTION_1",
      requiresProvincialRatification: true as const,
      provincesRequired: 13,
      orderPatch: { provincialCompetence: "strong_devolution" as const },
    };
    const tally = await simulateProvincialAssemblyDecision(db, "P01", proposal);
    expect(tally.yes + tally.no + tally.abstain).toBeGreaterThan(0);
    expect(typeof tally.approve).toBe("boolean");
  }, 60_000);

  it("insufficient provincial consent leaves proposal pending without ratification", async () => {
    await ensureProvincialGovernors(db);
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;
    const selectable = AMENDMENT_SUBJECTS.flatMap((s) =>
      s.alternatives
        .filter((a) => !a.isFounding && a.selectable)
        .map((a) => ({ subjectId: s.id, alternativeId: a.id })),
    )[0]!;
    const proposed = await proposeConstitutionalAmendment(db, {
      sponsorId: member.id,
      subjectId: selectable.subjectId,
      alternativeId: selectable.alternativeId,
      openHours: 0.01,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const [ws] = await db.select().from(worldState).limit(1);
    const meta = { ...(ws!.metadata as Record<string, unknown>) };
    const proposals = [...((meta.constitutionalProposals as unknown[]) ?? [])] as Array<
      Record<string, unknown>
    >;
    const idx = proposals.findIndex((p) => p.id === proposed.proposal.id);
    proposals[idx] = {
      ...proposals[idx],
      status: "pending_provincial",
      provincesRequired: 13,
      provincialYes: [],
      provincialNo: [],
      provincialVotes: [],
    };
    meta.constitutionalProposals = proposals;
    await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws!.id));

    for (const provinceId of ["P01", "P02", "P03"]) {
      const r = await commitProvincialAssemblyDecision(db, {
        proposalId: proposed.proposal.id,
        provinceId,
        approve: true,
        yesCount: 9,
        noCount: 5,
        abstainCount: 1,
        decidedBy: `provincial_assembly:${provinceId}`,
        mode: "provincial_assembly_npc",
      });
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.ratified).toBe(false);
    }

    const [ws2] = await db.select().from(worldState).limit(1);
    const proposals2 = ((ws2!.metadata as Record<string, unknown>).constitutionalProposals ??
      []) as Array<Record<string, unknown>>;
    const p = proposals2.find((x) => x.id === proposed.proposal.id);
    expect(p?.status).toBe("pending_provincial");
  }, 180_000);
});
