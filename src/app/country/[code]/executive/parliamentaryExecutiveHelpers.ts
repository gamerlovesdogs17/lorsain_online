import type { Db, ObjectId } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type { NPP } from "@/lib/db/types/npp";
import type { PoliticalParty } from "@/lib/db/types/party";
import type { CountryId } from "@/lib/constants/countries";
import { checkAppointmentEligibility } from "@/lib/turn/parliamentary/appointmentEligibility";
import { pmMemberNominationSeat } from "@/lib/government/pmMemberNomination";
import { resolveOppositionLeaderFromState } from "@/lib/parliament/oppositionLeader";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import type { OfficePlaque } from "./components/OfficePlaques";

export function characterHref(character: Character): string {
  return `/character/${character.sequentialId ?? character._id.toString()}`;
}

export function plaqueFor(
  meta: { title: string; sealGlyph: string; vacancyNote: string },
  character: Character | null,
  partyDoc: PoliticalParty | null,
  npp: NPP | null = null
): OfficePlaque {
  return {
    title: meta.title,
    sealGlyph: meta.sealGlyph,
    holder: character
      ? {
          name: character.name,
          href: characterHref(character),
          avatarUrl: character.avatarUrl,
          partyId: character.party,
          partyName: partyDoc?.name,
          partyColor: partyDoc?.color,
        }
      : npp
        ? {
            name: npp.name,
            avatarUrl: npp.avatarUrl,
            partyId: npp.party,
            partyName: partyDoc?.name,
            partyColor: partyDoc?.color,
          }
        : null,
    vacancyNote: meta.vacancyNote,
  };
}

export async function loadViewerMayAppointForHub({
  db,
  countryId,
  viewerCharacterId,
  govFormation,
  activeNoConfidenceVote,
  lowerChamberKey,
}: {
  db: Db;
  countryId: CountryId;
  viewerCharacterId: ObjectId | null;
  govFormation: { status?: string | null; majorityThreshold: number } | null;
  activeNoConfidenceVote: unknown;
  lowerChamberKey: string;
}): Promise<boolean> {
  if (
    !viewerCharacterId ||
    !govFormation ||
    !(
      govFormation.status === "pending" ||
      (govFormation.status === "formed" && activeNoConfidenceVote != null)
    )
  ) {
    return false;
  }
  const eligibility = await checkAppointmentEligibility(
    db,
    countryId,
    viewerCharacterId,
    govFormation.majorityThreshold
  );
  return (
    eligibility.eligible ||
    !!(await pmMemberNominationSeat(db, countryId, viewerCharacterId, lowerChamberKey))
  );
}

type OppositionArgs = Parameters<typeof resolveOppositionLeaderFromState>;

export async function loadOppositionForHub({
  db,
  countryId,
  seatsByParty,
  partyBySeq,
  govFormation,
  parlGov,
}: {
  db: Db;
  countryId: CountryId;
  seatsByParty: OppositionArgs[2];
  partyBySeq: OppositionArgs[3];
  govFormation: OppositionArgs[4];
  parlGov: OppositionArgs[5];
}): Promise<{
  leader: Character | null;
  npp: NPP | null;
  partyDoc: PoliticalParty | null;
}> {
  const result = await resolveOppositionLeaderFromState(
    db,
    countryId,
    seatsByParty,
    partyBySeq,
    govFormation,
    parlGov
  );
  if (!result) return { leader: null, npp: null, partyDoc: null };
  const [leader, npp] = await Promise.all([
    result.chairId
      ? charactersCollection(db).findOne({ _id: result.chairId })
      : Promise.resolve(null),
    result.nppId
      ? nppsCollection(db).findOne(
          { _id: result.nppId, countryId, retiredAt: null },
          { projection: { name: 1, party: 1, avatarUrl: 1 } }
        )
      : Promise.resolve(null),
  ]);
  return { leader, npp, partyDoc: result.partyDoc };
}
