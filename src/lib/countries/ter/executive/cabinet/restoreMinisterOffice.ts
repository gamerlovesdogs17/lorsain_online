import type { Db } from "mongodb";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { restoreCharacterOfficeAfterCabinet } from "@/lib/cabinet/restoreOffice";

/** Restore the office a Minister held before appointment after leaving the cabinet. */
export async function restoreTerenaMinisterOffice(
  tx: Db,
  member: CabinetMember,
  now: Date
): Promise<void> {
  if (member.isNPP === true && member.nppId) {
    const npp = await nppsCollection(tx).findOne(
      { _id: member.nppId },
      { projection: { currentOffice: 1 } }
    );
    const office = npp?.currentOffice as { type?: string; positionId?: string } | null | undefined;
    if (
      !office ||
      office.type !== "parliamentaryCabinet" ||
      office.positionId !== member.positionId
    )
      return;
    const seat = await electedOfficialsCollection(tx).findOne({
      countryId: "TER",
      officeType: "terAssembly",
      nppId: member.nppId,
      seatsHeld: { $gt: 0 },
    });
    if (seat) {
      await nppsCollection(tx).updateOne(
        { _id: member.nppId },
        {
          $set: {
            currentOffice: {
              type: "terAssembly",
              ...(seat.state ? { state: seat.state } : {}),
              ...(seat.constituencyId ? { constituencyId: seat.constituencyId } : {}),
              seatsHeld: seat.seatsHeld ?? 1,
            },
            updatedAt: now,
          },
        }
      );
    } else {
      await nppsCollection(tx).updateOne(
        { _id: member.nppId },
        { $unset: { currentOffice: "" }, $set: { updatedAt: now } }
      );
    }
    return;
  }
  if (member.characterId) {
    await restoreCharacterOfficeAfterCabinet(tx, "TER", member.characterId, now);
  }
}
