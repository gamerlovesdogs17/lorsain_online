import type { Db } from "mongodb";
import type { PoliticalParty } from "@/lib/db/types/party";
import type { PartyLeader } from "@/lib/parties/dto/partyView";
import { nppsCollection } from "@/lib/db/repositories/npps";

/** A player chair takes precedence; a retired or departed NPC confers no party office. */
export async function loadNationalNppChairs(
  db: Db,
  parties: readonly Pick<
    PoliticalParty,
    "_id" | "countryId" | "sequentialId" | "chairId" | "chairNppId"
  >[]
): Promise<Map<string, PartyLeader>> {
  const eligible = parties.filter((party) => !party.chairId && party.chairNppId);
  if (!eligible.length) return new Map();
  const people = await nppsCollection(db)
    .find(
      { _id: { $in: eligible.map((party) => party.chairNppId!) }, retiredAt: null },
      { projection: { countryId: 1, party: 1, sequentialId: 1, name: 1, avatarUrl: 1 } }
    )
    .toArray();
  const byId = new Map(people.map((person) => [person._id.toHexString(), person]));
  const leaders = new Map<string, PartyLeader>();
  for (const party of eligible) {
    const person = byId.get(party.chairNppId!.toHexString());
    if (
      !person ||
      person.countryId !== party.countryId ||
      person.party !== String(party.sequentialId)
    )
      continue;
    leaders.set(party._id.toHexString(), {
      id: person._id.toHexString(),
      sequentialId: person.sequentialId,
      name: person.name,
      avatarUrl: person.avatarUrl,
      isNPP: true,
    });
  }
  return leaders;
}
