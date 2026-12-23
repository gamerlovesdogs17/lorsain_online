import { ObjectId, type Db } from "mongodb";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { terenaCivilDateAtTurn, terenaResignationVacancy } from "../rules/presidentialElection";
import { boundSession } from "@/lib/db/sessionDb";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import { restoreTerenaActingDuties } from "../actingDuties";
import { processTerenaPresidentialTransition } from "./presidentialTransition";
import { appointTerenaGeneralSuccessor } from "./generalSuccession";

/** Restoration happens while the resigning actor still holds native presidential custody. */
export async function prepareTerenaActingResignation(db: Db, official: ElectedOfficial, now: Date) {
  assertTerenaConstitutionalTarget(db);
  if (!boundSession(db))
    throw new Error("Acting resignation requires the native authority transaction");
  const office = await electedOfficialsCollection(db).findOne({
    _id: official._id,
    countryId: "TER",
    officeType: "president",
  });
  const identity = official.nppId ? `npp:${official.nppId}` : `player:${official.characterId}`;
  if (
    !office?.isActing ||
    !office.terenaPresidentialVacancy ||
    !office.terenaActingService ||
    official.terenaActingService?.receiptId !== office.terenaActingService.receiptId ||
    official.terenaPresidentialVacancy?.receiptId !== office.terenaPresidentialVacancy.receiptId ||
    office.terenaActingService.endedAt ||
    office.terenaActingService.holderIdentity !== identity ||
    (office.nppId ? `npp:${office.nppId}` : `player:${office.characterId}`) !== identity
  )
    throw new Error("Acting resignation lost current native custody");
  const mandate = await electionsCollection(db).findOne({
    countryId: "TER",
    electionType: { $in: ["president", "special_president"] },
    "terenaPresidentialMandate.actingAppointment.vacancyReceiptId":
      office.terenaActingService.receiptId,
  });
  if (mandate)
    throw new Error("President-elect acting resignation requires its certified mandate lifecycle");
  await restoreTerenaActingDuties(db, now);
}

/** The caller's native resignation transaction owns both vacancy and continuity. */
export async function continueTerenaPresidentElectAfterResignation(
  db: Db,
  official: ElectedOfficial,
  now: Date,
  cause: "resignation" | "death" | "recall" | "impeachment" | "other" = "resignation"
): Promise<void> {
  if (official.countryId !== "TER" || official.officeType !== "president") return;
  const state = await gameStateCollection(db).findOne({ _id: "current" });
  if (state?.preset !== "2028-default" || state.startingYear !== 2028)
    throw new Error("Terena vacancy requires the isolated constitutional host");
  const civilDate = terenaCivilDateAtTurn(state.currentTurn, state.startingYear, {
    preIterationActive: state.preIteration?.active,
    preIterationTurns: state.preIterationTurns,
  });
  const election = await electionsCollection(db).findOne(
    {
      countryId: "TER",
      electionType: { $in: ["president", "special_president"] },
      status: "completed",
      "terenaPresidentialMandate.certification": { $exists: true },
      "terenaPresidentialMandate.assumedAt": { $exists: false },
    },
    { sort: { electionYear: 1, cycle: 1, _id: 1 } }
  );
  const mandate = election?.terenaPresidentialMandate;
  const presidentElectAvailable = !!(
    mandate?.certification &&
    mandate.certification.turn <= state.currentTurn &&
    civilDate < mandate.assumptionDate &&
    official.termEnds?.toISOString().slice(0, 10) === mandate.assumptionDate
  );
  const vacancy = terenaResignationVacancy({
    receiptId: new ObjectId().toHexString(),
    officeId: official._id.toHexString(),
    vacatedHolder: `${official.isNPP ? "npp" : "player"}:${official.isNPP ? official.nppId : official.characterId}`,
    civilDate,
    turn: state.currentTurn,
    ...(official.isActing ? { prior: official.terenaPresidentialVacancy } : {}),
  });
  if (cause !== "resignation") vacancy.cause = cause;
  const claimed = await electedOfficialsCollection(db).updateOne(
    {
      _id: official._id,
      countryId: "TER",
      officeType: "president",
      characterId: null,
      nppId: { $exists: false },
    },
    { $set: { terenaPresidentialVacancy: vacancy } }
  );
  if (claimed.matchedCount !== 1) throw new Error("Terena vacancy custody changed");
  if (!presidentElectAvailable) {
    await appointTerenaGeneralSuccessor(db, official, vacancy, now);
    return;
  }
  const result = await processTerenaPresidentialTransition(db, now, state.currentTurn);
  if (!("acting" in result) || result.acting !== 1)
    throw new Error("Terena vacancy has no supported acting appointment");
}
