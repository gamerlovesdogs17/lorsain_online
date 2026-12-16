import { type Db, type Document, type ObjectId } from "mongodb";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { yearOfTurn } from "@/lib/utils/gameDate";
import { isTerenaAgendaBill, mayDesignateTerenaPriority } from "../rules/legislativeAgenda";

/** Designation changes agenda priority, not passage, voting time or assent. */
export async function designateTerenaPriority(
  db: Db,
  input: { billId: ObjectId; actorId: ObjectId; actorKind: "character" | "npp"; now: Date }
) {
  return withAtomicStatusResult(db, async (tx) => {
    const key = input.actorKind === "npp" ? "nppId" : "characterId";
    const president = await electedOfficialsCollection(tx).findOne({
      countryId: "TER",
      officeType: "president",
      [key]: input.actorId,
      ...(input.actorKind === "character" ? { isNPP: { $ne: true } } : { isNPP: true }),
    });
    if (!president)
      return {
        status: 403,
        body: { error: "Only the current President may designate priority business." },
      };
    const bill = await billsCollection(tx).findOne({ _id: input.billId, countryId: "TER" });
    if (!bill) return { status: 404, body: { error: "Bill not found" } };
    if (bill.terenaPriority)
      return { status: 200, body: { message: "This bill already has a priority designation." } };
    if (!isTerenaAgendaBill(bill))
      return {
        status: 409,
        body: { error: "Only business awaiting Assembly scheduling may be designated." },
      };
    const state = await gameStateCollection(tx).findOne({ _id: "current" });
    if (state?.preset !== "2028-default" || state.startingYear !== 2028)
      return { status: 409, body: { error: "Terena's constitutional calendar is unavailable." } };
    const year = yearOfTurn(state.currentTurn, state.startingYear, {
      preIterationActive: state.preIteration?.active,
      preIterationTurns: state.preIterationTurns,
    });
    // Serialize concurrent designations, including those by a replaced President.
    const fence = await electedOfficialsCollection<Document>(tx).updateOne(
      { _id: president._id, countryId: "TER", officeType: "president", [key]: input.actorId },
      { $inc: { directiveRevision: 1 } }
    );
    if (fence.matchedCount !== 1)
      return { status: 409, body: { error: "The presidency changed. Please refresh." } };
    const used = await billsCollection(tx).countDocuments({
      countryId: "TER",
      "terenaPriority.year": year,
    });
    if (!mayDesignateTerenaPriority(used))
      return {
        status: 409,
        body: { error: "Three priority bills have already been designated this fictional year." },
      };
    const result = await billsCollection(tx).updateOne(
      { _id: bill._id, status: "proposed", terenaPriority: { $exists: false } },
      {
        $set: {
          terenaPriority: { year, designatedAt: input.now, presidentOfficeId: president._id },
          updatedAt: input.now,
        },
      }
    );
    if (result.modifiedCount !== 1)
      return { status: 409, body: { error: "The bill changed. Please refresh." } };
    return { status: 200, body: { message: "Priority business designated for the Assembly." } };
  });
}
