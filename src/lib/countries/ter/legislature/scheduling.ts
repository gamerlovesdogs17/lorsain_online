import { type Db, type Document, type ObjectId } from "mongodb";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { afterCommit, unboundDb } from "@/lib/db/sessionDb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { floorOpeningFields } from "@/lib/congress/floorLeadership";
import { notifyBillsVoteOpen } from "@/lib/turn/billLifecycle/lifecycleHelpers";
import { isTerenaAgendaBill } from "../rules/legislativeAgenda";
import { hasSuspendedTerenaDuties } from "../actingDuties";

export async function seatedTerenaSpeaker(db: Db, kind: "character" | "npp") {
  const key = kind === "npp" ? "nppId" : "characterId";
  const speaker = await electedOfficialsCollection(db).findOne({
    countryId: "TER",
    officeType: "speaker",
    [key]: { $ne: null },
    vacatedAt: { $exists: false },
    "terenaSpeakerTerm.status": { $ne: "ended" },
    ...(kind === "character" ? { isNPP: { $ne: true } } : { isNPP: true }),
  });
  const id = speaker?.[key];
  if (!id || hasSuspendedTerenaDuties(speaker!)) return null;
  if (kind === "npp") {
    const holder = await nppsCollection(db).findOne({ _id: id }, { projection: { retiredAt: 1 } });
    if (holder && holder.retiredAt != null) return null;
  }
  const mandate = await electedOfficialsCollection(db).findOne({
    countryId: "TER",
    officeType: "terAssembly",
    [key]: id,
    seatsHeld: { $gt: 0 },
  });
  return mandate && !hasSuspendedTerenaDuties(mandate) ? { speaker, mandate, id } : null;
}

/** A docket batch fences both offices and opens its ballots atomically. */
async function scheduleTerenaDocket(
  db: Db,
  input: {
    billIds: ObjectId[];
    actorId: ObjectId;
    actorKind: "character" | "npp";
    now: Date;
    turn: number;
  }
) {
  return withAtomicStatusResult(db, async (tx) => {
    const bills = await billsCollection(tx)
      .find({ _id: { $in: input.billIds } })
      .toArray();
    if (!bills.length || bills.length !== input.billIds.length || !bills.every(isTerenaAgendaBill))
      return { status: 409, body: { error: "This bill is not awaiting Assembly scheduling." } };
    const authority = await seatedTerenaSpeaker(tx, input.actorKind);
    if (!authority?.id.equals(input.actorId))
      return {
        status: 403,
        body: { error: "Only the seated Assembly Speaker can schedule this bill." },
      };
    const key = input.actorKind === "npp" ? "nppId" : "characterId";
    const fenced = await electedOfficialsCollection<Document>(tx).bulkWrite(
      [authority.speaker, authority.mandate].map((office) => ({
        updateOne: {
          filter: {
            _id: office._id,
            countryId: "TER",
            officeType: office.officeType,
            [key]: input.actorId,
          },
          update: { $inc: { directiveRevision: 1 } },
        },
      }))
    );
    if (fenced.matchedCount !== 2)
      return { status: 409, body: { error: "Assembly authority changed. Please refresh." } };
    const opened = await billsCollection(tx).updateMany(
      {
        _id: { $in: input.billIds },
        countryId: "TER",
        status: "proposed",
        floorLeadershipGate: true,
        originChamber: "terAssembly",
        currentChamber: "terAssembly",
      },
      { $set: floorOpeningFields(bills[0], input.now, input.turn) }
    );
    if (opened.modifiedCount !== bills.length)
      return { status: 409, body: { error: "The bill has changed. Please refresh." } };
    await afterCommit(tx, () =>
      notifyBillsVoteOpen(
        unboundDb(tx),
        bills.map((bill) => ({ bill, chamberType: "terAssembly" }))
      )
    );
    return { status: 200, body: { message: "Assembly voting is now open." } };
  });
}

export async function scheduleTerenaBill(
  db: Db,
  input: {
    billId: ObjectId;
    actorId: ObjectId;
    actorKind: "character" | "npp";
    now: Date;
    turn: number;
  }
) {
  return scheduleTerenaDocket(db, { ...input, billIds: [input.billId] });
}

/** NPC business uses the same authority and opening command as player business. */
export async function scheduleTerenaNpcBusiness(db: Db, now: Date, turn: number) {
  const authority = await seatedTerenaSpeaker(db, "npp");
  if (!authority) return;
  const pending = await billsCollection(db)
    .find({
      countryId: "TER",
      status: "proposed",
      floorLeadershipGate: true,
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
    })
    .sort({ "terenaPriority.year": -1, proposedAt: 1, _id: 1 })
    .limit(100)
    .toArray();
  if (pending.length)
    await scheduleTerenaDocket(db, {
      billIds: pending.map((bill) => bill._id),
      actorId: authority.id,
      actorKind: "npp",
      now,
      turn,
    });
}
