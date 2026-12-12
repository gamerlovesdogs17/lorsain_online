/**
 * Schedule a full national Assembly STV general election across all 48 constituencies
 * in one persistent world cycle. Counting reuses exact STV via resolveElectionAuthoritative.
 */
import { eq } from "drizzle-orm";
import { CANON_CONSTITUENCIES } from "@lorsain/content/geography";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { addRealDaysIso, addRealHoursIso } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  electionElectorates,
  electionWindows,
  elections,
  offices,
} from "../schema";

export const NATIONAL_ASSEMBLY_ELECTION_TYPE = "assembly_stv_constituency";

export async function scheduleNationalAssemblyGeneralElection(
  db: Database,
  opts?: {
    now?: Date;
    titlePrefix?: string;
    /** Compress windows for local accelerated scenarios (never for ordinary prod). */
    fast?: boolean;
  },
) {
  if (CANON_CONSTITUENCIES.length !== WORLD_CONFIG.institutions.constituencyCount) {
    return {
      ok: false as const,
      error: `Constituency count mismatch: ${CANON_CONSTITUENCIES.length} vs config`,
    };
  }

  const now = opts?.now ?? new Date();
  const fast =
    opts?.fast === true &&
    process.env.NODE_ENV !== "production" &&
    process.env.DEV_FAST_ELECTIONS === "true";

  let filingCloses: Date;
  let campaignOpens: Date;
  let campaignCloses: Date;
  let votingOpens: Date;
  let votingCloses: Date;
  if (fast) {
    filingCloses = new Date(now.getTime() + 30_000);
    campaignOpens = filingCloses;
    campaignCloses = new Date(campaignOpens.getTime() + 60_000);
    votingOpens = campaignCloses;
    votingCloses = new Date(votingOpens.getTime() + 30_000);
  } else {
    const filingDays = WORLD_CONFIG.institutions.filingWindowRealDays;
    const campaignDays = WORLD_CONFIG.institutions.campaignWindowRealDays;
    const voteHours = WORLD_CONFIG.institutions.openVoteWindowRealHours;
    filingCloses = new Date(addRealDaysIso(now, filingDays));
    campaignOpens = filingCloses;
    campaignCloses = new Date(addRealDaysIso(campaignOpens, campaignDays));
    votingOpens = campaignCloses;
    votingCloses = new Date(addRealHoursIso(votingOpens, voteHours));
  }

  let office = (
    await db.select().from(offices).where(eq(offices.officeType, "assembly_member")).limit(1)
  )[0];
  if (!office) {
    [office] = await db
      .insert(offices)
      .values({
        name: "Member of the National Assembly",
        officeType: "assembly_member",
        jurisdiction: "national",
        isElected: true,
        termLengthMonths: WORLD_CONFIG.simulation.ticksPerAssemblyTerm,
      })
      .returning();
  }

  const cycleId = `NAGE-${now.toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const created: string[] = [];
  const prefix = opts?.titlePrefix ?? "National Assembly general election";

  for (const c of CANON_CONSTITUENCIES) {
    const [el] = await db
      .insert(elections)
      .values({
        officeId: office!.id,
        electionType: NATIONAL_ASSEMBLY_ELECTION_TYPE,
        constituencyId: c.id,
        scheduledAt: now,
        status: "filing",
        simSeed: (c.district_number * 9973 + now.getUTCFullYear()) % 2_147_483_647,
        resultSummary: { nationalCycleId: cycleId, seats: c.seats },
      })
      .returning();

    await db.insert(electionWindows).values({
      electionId: el!.id,
      filingOpensAt: now,
      filingClosesAt: filingCloses,
      campaignOpensAt: campaignOpens,
      campaignClosesAt: campaignCloses,
      votingOpensAt: votingOpens,
      votingClosesAt: votingCloses,
      title: `${prefix} — ${c.name}`,
      seats: c.seats,
    });

    await db.insert(electionElectorates).values({
      electionId: el!.id,
      constituencyId: c.id,
      hiddenState: {
        seed: el!.simSeed ?? 1,
        salience: 0.55,
        support: {},
      },
    });

    created.push(el!.id);
  }

  return {
    ok: true as const,
    cycleId,
    electionIds: created,
    constituencyCount: created.length,
    windows: {
      filingCloses,
      campaignCloses,
      votingCloses,
    },
  };
}
