/**
 * Terena constitutional accountability read model.
 */
import type { Db, ObjectId } from "mongodb";
import { loadTerenaAssemblyRoster } from "../censure/shared";
import {
  holderIdentityOf,
  loadPresidentOffice,
  loadTerenaImpeachmentTargets,
  readAccountabilityState,
  type TerenaImpeachmentTarget,
} from "./shared";
import type {
  TerenaAccountabilityState,
  TerenaEmergencyDeclaration,
  TerenaImpeachmentMotion,
  TerenaRecallMotion,
} from "./rules";

export interface TerenaAccountabilityViewer {
  characterId: string | null;
  isPresident: boolean;
  isAssemblyMember: boolean;
  canFileRecall: boolean;
  canFileImpeachment: boolean;
  canDeclareEmergency: boolean;
  canVoteAssembly: boolean;
}

export interface TerenaAccountabilityRead {
  currentTurn: number;
  viewer: TerenaAccountabilityViewer;
  recalls: TerenaRecallMotion[];
  impeachments: TerenaImpeachmentMotion[];
  impeachmentTargets: TerenaImpeachmentTarget[];
  emergencies: TerenaEmergencyDeclaration[];
  history: TerenaAccountabilityState["history"];
}

export async function readTerenaAccountability(
  db: Db,
  input: { viewerCharacterId?: ObjectId; currentTurn: number }
): Promise<TerenaAccountabilityRead> {
  const [state, roster, president, impeachmentTargets] = await Promise.all([
    readAccountabilityState(db),
    loadTerenaAssemblyRoster(db),
    loadPresidentOffice(db),
    loadTerenaImpeachmentTargets(db),
  ]);
  const identity = input.viewerCharacterId
    ? `player:${input.viewerCharacterId.toHexString()}`
    : null;
  const member = identity ? roster.byIdentity.get(identity) : undefined;
  const isAssemblyMember = !!member && member.kind === "human" && member.eligibleSeats > 0;
  const isPresident = !!identity && !!president && holderIdentityOf(president) === identity;
  const openRecall = state.recalls.some(
    (row) => row.status === "assembly_vote" || row.status === "national_vote"
  );
  const openImpeachment = state.impeachments.some(
    (row) => row.status === "assembly_vote" || row.status === "court"
  );
  const openEmergency = state.emergencies.some(
    (row) => row.status === "pending_confirmation" || row.status === "active"
  );
  return {
    currentTurn: input.currentTurn,
    viewer: {
      characterId: input.viewerCharacterId?.toHexString() ?? null,
      isPresident,
      isAssemblyMember,
      canFileRecall: isAssemblyMember && !openRecall && !!president,
      canFileImpeachment: isAssemblyMember && !openImpeachment && impeachmentTargets.length > 0,
      canDeclareEmergency: isPresident && !openEmergency,
      canVoteAssembly: isAssemblyMember,
    },
    recalls: state.recalls.slice(-40),
    impeachments: state.impeachments.slice(-40),
    impeachmentTargets,
    emergencies: state.emergencies.slice(-30),
    history: state.history.slice(-80),
  };
}
