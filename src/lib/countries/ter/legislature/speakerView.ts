import type { Db } from "mongodb";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { seatedTerenaSpeaker } from "./scheduling";

export async function loadTerenaAssemblySpeaker(db: Db) {
  const [npc, player] = await Promise.all([
    seatedTerenaSpeaker(db, "npp"),
    seatedTerenaSpeaker(db, "character"),
  ]);
  if (npc && player) throw new Error("Assembly Speaker authority is ambiguous");
  const authority = npc ?? player;
  if (!authority) return null;
  const person = npc
    ? await nppsCollection(db).findOne(
        { _id: authority.id, countryId: "TER", retiredAt: null },
        { projection: { name: 1, sequentialId: 1, avatarUrl: 1 } }
      )
    : await charactersCollection(db).findOne(
        { _id: authority.id, countryId: "TER" },
        { projection: { name: 1, sequentialId: 1, avatarUrl: 1 } }
      );
  if (!person) return null;
  const rawParty = authority.speaker.party ?? null;
  const partySeq = rawParty ? Number.parseInt(rawParty, 10) : Number.NaN;
  const partyDoc = Number.isNaN(partySeq)
    ? null
    : await politicalPartiesCollection(db).findOne(
        { countryId: "TER", sequentialId: partySeq },
        { projection: { name: 1 } }
      );
  return {
    characterId: npc ? null : authority.id.toHexString(),
    nppId: npc ? authority.id.toHexString() : null,
    isNPP: !!npc,
    sequentialId: person.sequentialId,
    characterName: person.name,
    party: partyDoc?.name ?? rawParty,
    since: authority.speaker.electedAt?.toISOString() ?? null,
    avatarUrl: person.avatarUrl,
  };
}
