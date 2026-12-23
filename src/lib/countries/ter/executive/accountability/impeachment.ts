/**
 * Terena impeachment target custody and role-specific removal under Article V.
 * The Assembly charges by two-thirds vote and the Constitutional Court judges.
 */
import { ObjectId, type Db } from "mongodb";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { terenaSpeakerRowActive } from "../../legislature/speakerOffice";
import { restoreTerenaMinisterOffice } from "../cabinet/restoreMinisterOffice";
import { holderIdentityOf, loadPresidentOffice } from "./shared";
import type { TerenaImpeachableOffice, TerenaImpeachmentMotion } from "./rules";

export function impeachmentOffice(motion: TerenaImpeachmentMotion): TerenaImpeachableOffice {
  return motion.targetOffice ?? "president";
}

/** Whether the officer named by an impeachment motion still holds the seat. */
export async function impeachmentTargetStillHeld(
  tx: Db,
  motion: TerenaImpeachmentMotion
): Promise<boolean> {
  const office = impeachmentOffice(motion);
  if (office === "president") {
    const president = await loadPresidentOffice(tx);
    return !!president && holderIdentityOf(president) === motion.targetIdentity;
  }
  const president = await loadPresidentOffice(tx);
  if (president?.isActing && holderIdentityOf(president) === motion.targetIdentity) return false;
  if (!motion.targetOfficeId || !ObjectId.isValid(motion.targetOfficeId)) return false;
  const rowId = new ObjectId(motion.targetOfficeId);
  if (office === "minister") {
    const member = await cabinetMembersCollection(tx).findOne({
      _id: rowId,
      countryId: "TER",
      acting: { $ne: true },
    });
    return !!member && holderIdentityOf(member) === motion.targetIdentity;
  }
  const speaker = await electedOfficialsCollection(tx).findOne({
    _id: rowId,
    countryId: "TER",
    officeType: "speaker",
  });
  if (!speaker || !terenaSpeakerRowActive(speaker)) return false;
  return holderIdentityOf(speaker) === motion.targetIdentity;
}

async function removeImpeachedMinister(
  tx: Db,
  motion: TerenaImpeachmentMotion,
  now: Date
): Promise<boolean> {
  if (!motion.targetOfficeId || !ObjectId.isValid(motion.targetOfficeId)) return false;
  const members = cabinetMembersCollection(tx);
  const member = await members.findOne({
    _id: new ObjectId(motion.targetOfficeId),
    countryId: "TER",
    acting: { $ne: true },
  });
  if (!member || holderIdentityOf(member) !== motion.targetIdentity) return false;
  await restoreTerenaMinisterOffice(tx, member, now);
  const deleted = await members.deleteOne({ _id: member._id, countryId: "TER" });
  return deleted.deletedCount === 1;
}

async function restoreSpeakerHolderOffice(
  tx: Db,
  row: { nppId?: ObjectId | null; characterId?: ObjectId | null },
  now: Date
): Promise<void> {
  const seat = await electedOfficialsCollection(tx).findOne({
    countryId: "TER",
    officeType: "terAssembly",
    seatsHeld: { $gt: 0 },
    ...(row.nppId ? { nppId: row.nppId } : { characterId: row.characterId }),
  });
  const restored = seat
    ? {
        type: "terAssembly" as const,
        ...(seat.state ? { state: seat.state } : {}),
        ...(seat.constituencyId ? { constituencyId: seat.constituencyId } : {}),
        seatsHeld: seat.seatsHeld ?? 1,
      }
    : null;
  if (row.nppId) {
    await nppsCollection(tx).updateOne(
      { _id: row.nppId, "currentOffice.type": "speaker" },
      { $set: { currentOffice: restored, updatedAt: now } }
    );
  } else if (row.characterId) {
    await charactersCollection(tx).updateOne(
      { _id: row.characterId, "currentOffice.type": "speaker" },
      { $set: { currentOffice: restored, updatedAt: now } }
    );
  }
}

async function removeImpeachedSpeaker(
  tx: Db,
  motion: TerenaImpeachmentMotion,
  now: Date
): Promise<boolean> {
  if (!motion.targetOfficeId || !ObjectId.isValid(motion.targetOfficeId)) return false;
  const officials = electedOfficialsCollection(tx);
  const row = await officials.findOne({
    _id: new ObjectId(motion.targetOfficeId),
    countryId: "TER",
    officeType: "speaker",
  });
  if (!row || !terenaSpeakerRowActive(row) || holderIdentityOf(row) !== motion.targetIdentity) {
    return false;
  }
  const existingTerm = (row.terenaSpeakerTerm ?? {}) as Record<string, unknown>;
  const written = await officials.updateOne(
    { _id: row._id, countryId: "TER", officeType: "speaker" },
    {
      $set: {
        vacatedAt: now,
        vacancyReason: "impeachment",
        terenaSpeakerTerm: {
          ...existingTerm,
          status: "ended",
          endedAt: now,
          endedReason: "impeachment",
        },
        updatedAt: now,
      },
    }
  );
  if (written.matchedCount !== 1) return false;
  await restoreSpeakerHolderOffice(tx, row, now);
  return true;
}

/** Remove a convicted officer by role. The President path handles succession. */
export async function removeImpeachedOfficer(
  tx: Db,
  motion: TerenaImpeachmentMotion,
  now: Date
): Promise<boolean> {
  const office = impeachmentOffice(motion);
  if (office === "minister") return removeImpeachedMinister(tx, motion, now);
  if (office === "speaker") return removeImpeachedSpeaker(tx, motion, now);
  return false;
}
