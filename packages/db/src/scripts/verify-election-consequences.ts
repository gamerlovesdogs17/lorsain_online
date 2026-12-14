/**
 * Inspect resolved election consequences beyond status flags.
 * Localhost only.
 */
import { and, eq, isNull } from "drizzle-orm";
import { createDb } from "../index";
import {
  assemblySeats,
  candidacies,
  elections,
  officeHolders,
} from "../schema";

function assertLocal(url: string) {
  const u = url.toLowerCase();
  if (!u.includes("127.0.0.1") && !u.includes("localhost")) {
    console.error("localhost only");
    process.exit(2);
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL required");
    process.exit(1);
  }
  assertLocal(url);
  const db = createDb(url);

  const resolved = await db.select().from(elections).limit(50);
  const resolvedOnly = resolved.filter((e) => e.status === "resolved" || e.resolvedAt);

  const reports = [];
  for (const el of resolvedOnly.slice(0, 20)) {
    const cands = await db
      .select()
      .from(candidacies)
      .where(and(eq(candidacies.electionId, el.id), isNull(candidacies.withdrewAt)));
    const summary = (el.resultSummary ?? {}) as {
      elected?: string[];
      finalTallies?: Record<string, number>;
      quota?: number;
    };
    const elected = summary.elected ?? [];
    let seatRows: (typeof assemblySeats.$inferSelect)[] = [];
    if (el.constituencyId) {
      const allSeats = await db
        .select()
        .from(assemblySeats)
        .where(eq(assemblySeats.constituencyId, el.constituencyId));
      seatRows = allSeats.filter((s) => !s.vacatedAt);
    }
    let officesForWinners = 0;
    for (const pid of elected) {
      const holders = await db
        .select()
        .from(officeHolders)
        .where(eq(officeHolders.politicianId, pid));
      if (holders.some((h) => !h.endedAt)) officesForWinners += 1;
    }
    const winnersOnSeats = seatRows.filter(
      (s) => s.politicianId && elected.includes(s.politicianId),
    );
    reports.push({
      electionId: el.id,
      constituencyId: el.constituencyId,
      candidacies: cands.length,
      electedCount: elected.length,
      quota: summary.quota ?? null,
      talliesPresent: Boolean(summary.finalTallies && Object.keys(summary.finalTallies).length),
      seatsOccupiedMatchingWinners: winnersOnSeats.length,
      seatsInConstituency: seatRows.length,
      officeHoldersForWinners: officesForWinners,
      resolvedAt: el.resolvedAt,
    });
  }

  console.log(
    JSON.stringify(
      {
        resolvedElections: reports.length,
        reports,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
