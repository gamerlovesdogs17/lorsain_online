import { eq } from "drizzle-orm";
import { createDb } from "../index";
import { politicians } from "../schema";
import { getPresidentId } from "../services/legislature-authoritative";
import {
  addProgrammeItem,
  appointMinister,
  createPresidentialElection,
  ensureDefaultPortfolios,
  proposeCoalition,
} from "../services/executive-authoritative";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL required");
const db = createDb(url);

await ensureDefaultPortfolios(db);
const presidentId = await getPresidentId(db);
const npcs = await db.select().from(politicians).where(eq(politicians.isNpc, true)).limit(8);
const others = npcs.filter((p) => p.id !== presidentId);

if (presidentId && others[0] && others[1]) {
  await appointMinister(db, {
    actorPoliticianId: presidentId,
    portfolioId: "finance",
    appointeeId: others[0].id,
  });
  await appointMinister(db, {
    actorPoliticianId: presidentId,
    portfolioId: "interior",
    appointeeId: others[1].id,
  });
  await addProgrammeItem(db, {
    actorPoliticianId: presidentId,
    title: "National housing guarantee",
    notes: "Phase 3 visual QA programme item",
  });
  await proposeCoalition(db, {
    proposedBy: presidentId,
    title: "Working majority understanding",
    partyIds: ["PARTY_LAB", "PARTY_GRN"],
    body: "Legislative cooperation for the session — not investiture.",
  });
}

if (others.length >= 2) {
  await createPresidentialElection(db, {
    candidatePoliticianIds: others.slice(0, 3).map((p) => p.id),
    favorFirst: true,
    title: "Phase 3 Visual QA Presidential Race",
  });
}

console.log("Phase 3 visual fixtures ready", { presidentId, ministers: others.slice(0, 2).map((p) => p.id) });
process.exit(0);
