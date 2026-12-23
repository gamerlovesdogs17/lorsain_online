import type { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { readTerenaAssemblyLeadership } from "./leadership/read";
import { readTerenaCommittees } from "./committees/read";

export interface TerenaAssemblyOfficeRead {
  currentTurn: number;
  signedIn: boolean;
  characterName: string | null;
  seated: boolean;
  speaker: boolean;
  partyName: string | null;
  partyColor: string | null;
  offices: Array<{ officeLabel: string; partyName: string }>;
  committees: Array<{ id: string; name: string; isChair: boolean }>;
  openContests: Array<{
    electionId: string;
    officeLabel: string;
    partyName: string;
    status: string;
    viewerHasVoted: boolean;
    viewerIsCandidate: boolean;
  }>;
}

export async function readTerenaAssemblyOffice(
  db: Db,
  input: { currentTurn: number; viewerCharacterId: ObjectId | null; characterName: string | null }
): Promise<TerenaAssemblyOfficeRead> {
  if (!input.viewerCharacterId) {
    return {
      currentTurn: input.currentTurn,
      signedIn: false,
      characterName: null,
      seated: false,
      speaker: false,
      partyName: null,
      partyColor: null,
      offices: [],
      committees: [],
      openContests: [],
    };
  }
  const [leadership, committees, speakerOffice] = await Promise.all([
    readTerenaAssemblyLeadership(db, {
      currentTurn: input.currentTurn,
      viewerCharacterId: input.viewerCharacterId,
    }),
    readTerenaCommittees(db, {
      currentTurn: input.currentTurn,
      viewerCharacterId: input.viewerCharacterId,
    }),
    electedOfficialsCollection(db).findOne(
      {
        countryId: "TER",
        officeType: "speaker",
        characterId: input.viewerCharacterId,
        isNPP: { $ne: true },
      },
      { projection: { _id: 1 } }
    ),
  ]);
  const identity = leadership.viewer.identity;
  const viewerParty = leadership.parties.find((party) => party.party === leadership.viewer.party);
  const offices: Array<{ officeLabel: string; partyName: string }> = [];
  const openContests: TerenaAssemblyOfficeRead["openContests"] = [];
  for (const party of leadership.parties) {
    if (identity) {
      if (party.floorLeader?.identity === identity) {
        offices.push({ officeLabel: "Floor Leader", partyName: party.partyName });
      }
      if (party.whip?.identity === identity) {
        offices.push({ officeLabel: "Whip", partyName: party.partyName });
      }
    }
    if (!leadership.viewer.seated || party.party !== leadership.viewer.party) continue;
    for (const contest of party.contests) {
      openContests.push({
        electionId: contest.electionId,
        officeLabel: contest.officeLabel,
        partyName: party.partyName,
        status: contest.status,
        viewerHasVoted: contest.viewerHasVoted,
        viewerIsCandidate: contest.candidates.some((candidate) => candidate.isViewer),
      });
    }
  }
  const committeeNames = new Map(committees.committees.map((row) => [row.id, row]));
  const memberCommittees = committees.viewer.committees.flatMap((id) => {
    const row = committeeNames.get(id as (typeof committees.committees)[number]["id"]);
    if (!row) return [];
    return [
      {
        id: row.id,
        name: row.name,
        isChair: row.chair?.memberId === committees.viewer.memberId,
      },
    ];
  });
  return {
    currentTurn: input.currentTurn,
    signedIn: true,
    characterName: input.characterName,
    seated: leadership.viewer.seated,
    speaker: Boolean(speakerOffice),
    partyName: viewerParty?.partyName ?? null,
    partyColor: viewerParty?.partyColor ?? null,
    offices,
    committees: memberCommittees,
    openContests,
  };
}
