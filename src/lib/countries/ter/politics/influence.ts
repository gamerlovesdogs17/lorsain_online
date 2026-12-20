/**
 * Recomputes a Terena caucus's stored organizational influence from current
 * active membership, party size and chair office state.
 */
import type { Db, ObjectId } from "mongodb";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { computeOrganizationInfluence } from "./rules";

function officeTypeOf(office: unknown): string | null {
  if (!office) return null;
  if (typeof office === "string") return office;
  if (typeof office === "object" && "type" in office) {
    return String((office as { type?: unknown }).type ?? "");
  }
  return null;
}

export async function refreshTerenaCaucusInfluence(
  db: Db,
  caucusId: ObjectId,
  now: Date = new Date()
): Promise<number | null> {
  const caucus = await caucusesCollection(db).findOne({
    _id: caucusId,
    countryId: "TER",
    disbandedAt: null,
  });
  if (!caucus) return null;
  const [nppMembers, playerMembers, partyNpps, partyPlayers, chairCharacter, chairNpp] =
    await Promise.all([
      caucusMembershipsCollection(db).countDocuments({
        caucusId,
        status: "active",
        memberType: "npp",
      }),
      caucusMembershipsCollection(db).countDocuments({
        caucusId,
        status: "active",
        memberType: "character",
      }),
      nppsCollection(db).countDocuments({
        countryId: "TER",
        party: caucus.partyId,
        retiredAt: null,
      }),
      charactersCollection(db).countDocuments({ countryId: "TER", party: caucus.partyId }),
      caucus.chairId
        ? charactersCollection(db).findOne(
            { _id: caucus.chairId },
            { projection: { currentOffice: 1 } }
          )
        : Promise.resolve(null),
      caucus.chairNppId
        ? nppsCollection(db).findOne(
            { _id: caucus.chairNppId },
            { projection: { currentOffice: 1 } }
          )
        : Promise.resolve(null),
    ]);
  const memberCount = nppMembers + playerMembers;
  const influence = computeOrganizationInfluence({
    memberCount,
    partyMemberCount: partyNpps + partyPlayers || memberCount,
    canonicalShare: caucus.canonicalShare,
    chairHoldsPartyOffice: !!(caucus.chairId || caucus.chairNppId),
    chairHoldsAssemblySeat:
      officeTypeOf(chairCharacter?.currentOffice ?? chairNpp?.currentOffice) === "terAssembly",
  });
  await caucusesCollection(db).updateOne(
    { _id: caucusId },
    { $set: { organizationInfluence: influence, updatedAt: now } }
  );
  return influence;
}
