/**
 * Terena constitutional accountability lifecycle host.
 *
 * Advances Assembly recall referrals, national recall votes, impeachment
 * charges and Court judgments, emergency declarations, Assembly confirmation
 * / extension / termination and expedited judicial review. Human ballots are
 * recorded by commands and are never overwritten by autonomous NPC votes.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import { hasSuspendedTerenaDuties, restoreTerenaActingDuties } from "../../actingDuties";
import { scheduleTerenaSpecialPresidentialElection } from "../../elections/specialPresidentialElection";
import { terenaActingDutyPlan, type TerenaActingService } from "../../rules/actingDuties";
import {
  fileTerenaConstitutionalCase,
  type TerenaConstitutionalCase,
  type TerenaJudicialState,
} from "../../judicial";
import { loadTerenaAssemblyRoster, type TerenaAssemblyRoster } from "../censure/shared";
import { restoreCensuredMinisterOffice } from "../censure/host";
import {
  tallyTerenaRecallNationalVote,
  tallyTerenaWeightedVotes,
  terenaEmergencyAssemblySeatsRequired,
  terenaEmergencyDelayTurns,
  terenaEmergencyNppChoice,
  terenaImpeachmentNppChoice,
  terenaImpeachmentRetryAfterTurn,
  terenaImpeachmentSeatsRequired,
  terenaPresidentialRemovalNppChoice,
  terenaRecallNationalNppChoice,
  terenaRecallNationalVoteTimeline,
  terenaRecallRetryAfterTurn,
  terenaRecallSeatsRequired,
  type TerenaAccountabilityChoice,
  type TerenaAccountabilityHistoryEntry,
  type TerenaAccountabilityLeaderInput,
  type TerenaAccountabilityState,
  type TerenaAccountabilityVote,
  type TerenaEmergencyDeclaration,
  type TerenaEmergencyMotionKind,
  type TerenaImpeachableOffice,
  type TerenaImpeachmentMotion,
  type TerenaRecallMotion,
  type TerenaRecallNationalChoice,
  type TerenaRecallSuccession,
} from "./rules";
import {
  accountabilityCivilDate,
  accountabilityCollection,
  accountabilityId,
  holderIdentityOf,
  loadPresidentOffice,
  loadStanceForIdentity,
  readAccountabilityState,
  stanceOfPolicies,
  validAccountabilityTime,
  writeAccountabilityState,
} from "./shared";

export interface TerenaAccountabilityLifecycleResult {
  recallAssemblyResolved: number;
  recallNationalResolved: number;
  recallsRemoved: number;
  impeachmentAssemblyResolved: number;
  impeachmentsCharged: number;
  impeachmentsResolved: number;
  impeachmentsRemoved: number;
  emergencyMotionsResolved: number;
  emergenciesResolved: number;
  npcVotesCast: number;
  courtCasesFiled: number;
  successionSeated: number;
}

function zeroResult(): TerenaAccountabilityLifecycleResult {
  return {
    recallAssemblyResolved: 0,
    recallNationalResolved: 0,
    recallsRemoved: 0,
    impeachmentAssemblyResolved: 0,
    impeachmentsCharged: 0,
    impeachmentsResolved: 0,
    impeachmentsRemoved: 0,
    emergencyMotionsResolved: 0,
    emergenciesResolved: 0,
    npcVotesCast: 0,
    courtCasesFiled: 0,
    successionSeated: 0,
  };
}

interface NppVoterProfile {
  party: string;
  stance: { economic: number; social: number } | null;
}

interface SuccessorCandidate {
  identity: string;
  name: string;
  party?: string;
  nppId?: ObjectId;
  characterId?: ObjectId;
  isNPP: boolean;
}

function logHistory(
  state: TerenaAccountabilityState,
  kind: TerenaAccountabilityHistoryEntry["kind"],
  motionId: string,
  currentTurn: number,
  now: Date,
  summary: string
): void {
  state.history.push({
    id: accountabilityId(),
    kind,
    at: now,
    turn: currentTurn,
    motionId,
    summary,
  });
}

function allEligibleVoted(
  roster: TerenaAssemblyRoster,
  votes: Readonly<Record<string, { choice: unknown } | undefined>>
): boolean {
  const eligible = roster.entries.filter((entry) => entry.eligibleSeats > 0);
  return eligible.length > 0 && eligible.every((entry) => !!votes[entry.identity]);
}

function holderOfRow(row: {
  isNPP?: boolean | null;
  nppId?: ObjectId | null;
  characterId?: ObjectId | null;
}): { identity: string; nppId?: ObjectId; characterId?: ObjectId; isNPP: boolean } | null {
  if (row.isNPP === true && row.nppId) {
    return { identity: `npp:${row.nppId.toHexString()}`, nppId: row.nppId, isNPP: true };
  }
  if (row.characterId) {
    return {
      identity: `player:${row.characterId.toHexString()}`,
      characterId: row.characterId,
      isNPP: false,
    };
  }
  if (row.nppId) {
    return { identity: `npp:${row.nppId.toHexString()}`, nppId: row.nppId, isNPP: true };
  }
  return null;
}

async function loadNppProfiles(
  tx: Db,
  roster: TerenaAssemblyRoster
): Promise<Map<string, NppVoterProfile>> {
  const ids = roster.entries.filter((entry) => entry.kind === "npp").map((entry) => entry.id);
  if (ids.length === 0) return new Map();
  const rows = await nppsCollection(tx)
    .find({ _id: { $in: ids }, countryId: "TER" }, { projection: { party: 1, policies: 1 } })
    .toArray();
  return new Map(
    rows.map((row) => [
      `npp:${row._id.toHexString()}`,
      {
        party: row.party ?? "independent",
        stance: stanceOfPolicies(row.policies),
      },
    ])
  );
}

async function loadLeaderStance(
  tx: Db,
  president: ElectedOfficial | null
): Promise<{ economic: number; social: number } | null> {
  if (!president) return null;
  if (president.nppId) {
    const row = await nppsCollection(tx).findOne(
      { _id: president.nppId, countryId: "TER" },
      { projection: { policies: 1 } }
    );
    return stanceOfPolicies(row?.policies);
  }
  if (president.characterId) {
    const row = await charactersCollection(tx).findOne(
      { _id: president.characterId, countryId: "TER" },
      { projection: { policies: 1 } }
    );
    return stanceOfPolicies(row?.policies);
  }
  return null;
}

function castRecallAssemblyNpcVotes(params: {
  roster: TerenaAssemblyRoster;
  profiles: Map<string, NppVoterProfile>;
  votes: Record<string, TerenaAccountabilityVote>;
  motion: TerenaRecallMotion;
  leaderStance: { economic: number; social: number } | null;
  currentTurn: number;
}): number {
  let cast = 0;
  for (const entry of params.roster.entries) {
    if (entry.kind !== "npp" || entry.eligibleSeats < 1) continue;
    if (params.votes[entry.identity]) continue;
    const profile = params.profiles.get(entry.identity);
    const input: TerenaAccountabilityLeaderInput = {
      nppParty: profile?.party ?? entry.party,
      leaderParty: params.motion.targetParty ?? null,
      nppStance: profile?.stance ?? null,
      leaderStance: params.leaderStance,
      coalitionPartner: false,
      publicApproval: null,
    };
    const preference = terenaPresidentialRemovalNppChoice(input);
    const choice: TerenaAccountabilityChoice =
      preference === "remove" ? "for" : preference === "retain" ? "against" : "abstain";
    params.votes[entry.identity] = { choice, castTurn: params.currentTurn };
    cast += 1;
  }
  return cast;
}

function impeachmentOffice(motion: TerenaImpeachmentMotion): TerenaImpeachableOffice {
  return motion.targetOffice ?? "president";
}

/** Whether the officer named by an impeachment motion still holds the seat. */
async function impeachmentTargetStillHeld(
  tx: Db,
  motion: TerenaImpeachmentMotion
): Promise<boolean> {
  const office = impeachmentOffice(motion);
  if (office === "president") {
    const president = await loadPresidentOffice(tx);
    return !!president && holderIdentityOf(president) === motion.targetIdentity;
  }
  if (!motion.targetOfficeId || !ObjectId.isValid(motion.targetOfficeId)) return false;
  const rowId = new ObjectId(motion.targetOfficeId);
  if (office === "minister") {
    const member = await cabinetMembersCollection(tx).findOne({
      _id: rowId,
      countryId: "TER",
      acting: { $ne: true },
    });
    const identity = member?.nppId
      ? `npp:${member.nppId.toHexString()}`
      : member?.characterId
        ? `player:${member.characterId.toHexString()}`
        : null;
    return identity === motion.targetIdentity;
  }
  const speaker = await electedOfficialsCollection(tx).findOne({
    _id: rowId,
    countryId: "TER",
    officeType: "speaker",
    seatsHeld: { $gt: 0 },
  });
  if (!speaker || speaker.vacatedAt || speaker.terenaSpeakerTerm?.status === "ended") return false;
  const identity = speaker.nppId
    ? `npp:${speaker.nppId.toHexString()}`
    : speaker.characterId
      ? `player:${speaker.characterId.toHexString()}`
      : null;
  return identity === motion.targetIdentity;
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
  if (!member) return false;
  const identity = member.nppId
    ? `npp:${member.nppId.toHexString()}`
    : member.characterId
      ? `player:${member.characterId.toHexString()}`
      : null;
  if (identity !== motion.targetIdentity) return false;
  await restoreCensuredMinisterOffice(tx, member, now);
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
  if (!row || row.vacatedAt || row.terenaSpeakerTerm?.status === "ended") return false;
  const identity = row.nppId
    ? `npp:${row.nppId.toHexString()}`
    : row.characterId
      ? `player:${row.characterId.toHexString()}`
      : null;
  if (identity !== motion.targetIdentity) return false;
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

function castImpeachmentAssemblyNpcVotes(params: {
  roster: TerenaAssemblyRoster;
  profiles: Map<string, NppVoterProfile>;
  votes: Record<string, TerenaAccountabilityVote>;
  motion: TerenaImpeachmentMotion;
  leaderStance: { economic: number; social: number } | null;
  currentTurn: number;
}): number {
  let cast = 0;
  for (const entry of params.roster.entries) {
    if (entry.kind !== "npp" || entry.eligibleSeats < 1) continue;
    if (params.votes[entry.identity]) continue;
    const profile = params.profiles.get(entry.identity);
    const choice = terenaImpeachmentNppChoice({
      nppParty: profile?.party ?? entry.party,
      leaderParty: params.motion.targetParty ?? null,
      nppStance: profile?.stance ?? null,
      leaderStance: params.leaderStance,
      coalitionPartner: false,
      publicApproval: null,
    });
    params.votes[entry.identity] = { choice, castTurn: params.currentTurn };
    cast += 1;
  }
  return cast;
}

function castEmergencyNpcVotes(params: {
  roster: TerenaAssemblyRoster;
  profiles: Map<string, NppVoterProfile>;
  emergency: TerenaEmergencyDeclaration;
  kind: TerenaEmergencyMotionKind;
  requestedExtensionDays?: number;
  votes: Record<string, TerenaAccountabilityVote>;
  leaderStance: { economic: number; social: number } | null;
  currentTurn: number;
}): number {
  let cast = 0;
  for (const entry of params.roster.entries) {
    if (entry.kind !== "npp" || entry.eligibleSeats < 1) continue;
    if (params.votes[entry.identity]) continue;
    const profile = params.profiles.get(entry.identity);
    const choice = terenaEmergencyNppChoice({
      kind: params.kind,
      nppParty: profile?.party ?? entry.party,
      leaderParty: params.emergency.declaredParty ?? null,
      nppStance: profile?.stance ?? null,
      leaderStance: params.leaderStance,
      coalitionPartner: false,
      publicApproval: null,
      emergencyAgeTurns: Math.max(0, params.currentTurn - params.emergency.declaredTurn),
      requestedExtensionDays: params.requestedExtensionDays,
    });
    params.votes[entry.identity] = { choice, castTurn: params.currentTurn };
    cast += 1;
  }
  return cast;
}

async function readJudicialCases(tx: Db): Promise<TerenaConstitutionalCase[]> {
  const row = (await accountabilityCollection(tx).findOne(
    { _id: "TER" },
    { projection: { terenaJudicial: 1 } }
  )) as (Document & { terenaJudicial?: TerenaJudicialState }) | null;
  return row?.terenaJudicial?.cases ?? [];
}

async function ensureEmergencyCourtCase(
  tx: Db,
  emergency: TerenaEmergencyDeclaration,
  currentTurn: number,
  civilDate: string,
  now: Date,
  caseById: Map<string, TerenaConstitutionalCase>
): Promise<{ filed: boolean; legalCase?: TerenaConstitutionalCase }> {
  if (!emergency.rule.courtReviewRequired) return { filed: false };
  const existing = emergency.courtCaseId ? caseById.get(emergency.courtCaseId) : undefined;
  if (existing) return { filed: false, legalCase: existing };
  const caseId = emergency.courtCaseId ?? emergency.id;
  const filed = await fileTerenaConstitutionalCase(tx, {
    caseId,
    title: `Expedited review of emergency declared on ${emergency.declaredDate}`,
    kind: "emergency_review",
    ground: "proportionality",
    challengedType: "emergency",
    challengedId: emergency.id,
    filedBy: emergency.declaredByName,
    question: "Are the emergency measures necessary, proportionate and temporary under Article X?",
    turn: currentTurn,
    date: civilDate,
    now,
  });
  if (filed.ok) {
    emergency.courtCaseId = filed.legalCase.id;
    caseById.set(filed.legalCase.id, filed.legalCase);
    return { filed: true, legalCase: filed.legalCase };
  }
  if (/fresh case id/i.test(filed.error)) {
    const cases = await readJudicialCases(tx);
    const found = cases.find((row) => row.id === caseId);
    if (found) {
      emergency.courtCaseId = found.id;
      caseById.set(found.id, found);
      return { filed: false, legalCase: found };
    }
  }
  throw new Error(`Emergency Court review filing failed: ${filed.error}`);
}

async function seatActingSuccessor(
  tx: Db,
  office: ElectedOfficial,
  excludeIdentity: string,
  receiptId: string,
  now: Date,
  currentTurn: number,
  civilDate: string
): Promise<TerenaRecallSuccession> {
  const [speakerRows, cabinetRows] = await Promise.all([
    electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", officeType: "speaker", seatsHeld: { $gt: 0 } },
        {
          projection: {
            officeType: 1,
            state: 1,
            nppId: 1,
            characterId: 1,
            isNPP: 1,
            characterName: 1,
            party: 1,
            seatsHeld: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
    cabinetMembersCollection(tx)
      .find(
        {
          countryId: "TER",
          positionId: {
            $in: ["minister_of_justice", "minister_of_finance", "minister_of_foreign_affairs"],
          },
        },
        {
          projection: {
            positionId: 1,
            nppId: 1,
            characterId: 1,
            isNPP: 1,
            characterName: 1,
            party: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
  ]);
  const ordered: SuccessorCandidate[] = [];
  const seen = new Set<string>();
  const addCandidate = (row: {
    isNPP?: boolean | null;
    nppId?: ObjectId | null;
    characterId?: ObjectId | null;
    characterName?: string;
    party?: string;
    terenaDutySuspension?: unknown;
  }) => {
    const holder = holderOfRow(row);
    if (!holder || holder.identity === excludeIdentity || seen.has(holder.identity)) return;
    if (hasSuspendedTerenaDuties(row as never)) return;
    seen.add(holder.identity);
    ordered.push({
      ...holder,
      name: row.characterName ?? "Terena official",
      ...(row.party ? { party: row.party } : {}),
    });
  };
  for (const row of speakerRows) addCandidate(row);
  for (const positionId of [
    "minister_of_justice",
    "minister_of_finance",
    "minister_of_foreign_affairs",
  ]) {
    const row = cabinetRows.find((item) => item.positionId === positionId);
    if (row) addCandidate(row);
  }
  const candidate = ordered[0];
  if (!candidate) {
    return { actingIdentity: null, actingName: null, pending: true };
  }
  const holderFilter: { nppId?: ObjectId; characterId?: ObjectId } = candidate.nppId
    ? { nppId: candidate.nppId }
    : { characterId: candidate.characterId };
  const [person, electedRows, heldCabinet] = await Promise.all([
    candidate.nppId
      ? nppsCollection(tx).findOne(
          { _id: candidate.nppId, countryId: "TER" },
          { projection: { currentOffice: 1, retiredAt: 1 } }
        )
      : charactersCollection(tx).findOne(
          { _id: candidate.characterId, countryId: "TER" },
          { projection: { currentOffice: 1 } }
        ),
    electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", ...holderFilter, officeType: { $ne: "president" } },
        {
          projection: {
            officeType: 1,
            nppId: 1,
            characterId: 1,
            isNPP: 1,
            seatsHeld: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
    cabinetMembersCollection(tx)
      .find(
        { countryId: "TER", ...holderFilter },
        {
          projection: {
            positionId: 1,
            nppId: 1,
            characterId: 1,
            isNPP: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
  ]);
  if (!person) return { actingIdentity: null, actingName: null, pending: true };
  if (candidate.nppId && (person as { retiredAt?: Date | null }).retiredAt) {
    return { actingIdentity: null, actingName: null, pending: true };
  }
  const retainedElected = electedRows.filter(
    (row) => (row.seatsHeld ?? 0) > 0 && !hasSuspendedTerenaDuties(row)
  );
  if (
    retainedElected.length !== electedRows.length ||
    heldCabinet.some((row) => hasSuspendedTerenaDuties(row))
  ) {
    return { actingIdentity: null, actingName: null, pending: true };
  }
  const duties = [
    ...retainedElected.map((row) => ({
      id: row._id.toHexString(),
      kind: "elected" as const,
      countryId: "TER",
      duty: row.officeType,
    })),
    ...heldCabinet.map((row) => ({
      id: row._id.toHexString(),
      kind: "cabinet" as const,
      countryId: "TER",
      duty: row.positionId,
    })),
  ];
  const rawPrior = (person as { currentOffice?: { type?: string; state?: string } | null })
    .currentOffice;
  const priorOffice =
    duties.length > 0 &&
    rawPrior?.type &&
    ["speaker", "terAssembly", "terCabinet", "parliamentaryCabinet"].includes(rawPrior.type)
      ? { type: rawPrior.type, ...(rawPrior.state ? { state: rawPrior.state } : {}) }
      : null;
  let plan: TerenaActingService;
  try {
    plan = terenaActingDutyPlan({
      receiptId,
      holderIdentity: candidate.identity,
      civilDate,
      turn: currentTurn,
      priorOffice,
      duties,
    });
  } catch {
    return { actingIdentity: null, actingName: null, pending: true };
  }
  if (retainedElected.length > 0) {
    const ops: AnyBulkWriteOperation<ElectedOfficial>[] = retainedElected.map((row) => ({
      updateOne: {
        filter: { _id: row._id, ...holderFilter },
        update: {
          $set: { terenaDutySuspension: { receiptId, holderIdentity: candidate.identity } },
          $inc: { directiveRevision: 1 },
        },
      },
    }));
    const write = await electedOfficialsCollection(tx).bulkWrite(ops);
    if (write.matchedCount !== retainedElected.length) {
      throw new Error("Acting successor retained mandate custody changed");
    }
  }
  if (heldCabinet.length > 0) {
    const ops: AnyBulkWriteOperation<CabinetMember>[] = heldCabinet.map((row) => ({
      updateOne: {
        filter: { _id: row._id, ...holderFilter },
        update: {
          $set: { terenaDutySuspension: { receiptId, holderIdentity: candidate.identity } },
          $inc: { fiscalAuthorityRevision: 1 },
        },
      },
    }));
    const write = await cabinetMembersCollection(tx).bulkWrite(ops);
    if (write.matchedCount !== heldCabinet.length) {
      throw new Error("Acting successor retained cabinet custody changed");
    }
  }
  if (candidate.nppId) {
    const written = await nppsCollection(tx).updateOne(
      { _id: candidate.nppId, countryId: "TER" },
      {
        $set: {
          currentOffice: { type: "president" },
          ...(candidate.party ? { party: candidate.party } : {}),
          updatedAt: now,
        },
      }
    );
    if (written.matchedCount !== 1) throw new Error("Acting successor identity changed");
  } else if (candidate.characterId) {
    const written = await charactersCollection(tx).updateOne(
      { _id: candidate.characterId, countryId: "TER" },
      { $set: { currentOffice: { type: "president" }, updatedAt: now } }
    );
    if (written.matchedCount !== 1) throw new Error("Acting successor identity changed");
  }
  const setFields: Record<string, unknown> = {
    characterId: candidate.nppId ? null : candidate.characterId,
    isNPP: candidate.isNPP,
    characterName: candidate.name,
    party: candidate.party ?? "independent",
    isActing: true,
    electedAt: now,
    updatedAt: now,
    terenaActingService: plan,
  };
  const unsetFields: Record<string, ""> = {
    terenaDutySuspension: "",
    terenaPresidentialVacancy: "",
    terenaAccountabilityVacancy: "",
    vacatedAt: "",
    vacancyReason: "",
  };
  if (candidate.nppId) setFields.nppId = candidate.nppId;
  else unsetFields.nppId = "";
  const written = await electedOfficialsCollection(tx).updateOne(
    { _id: office._id, countryId: "TER", officeType: "president" },
    { $set: setFields as never, $unset: unsetFields }
  );
  if (written.matchedCount !== 1) throw new Error("Presidential office custody changed");
  return {
    actingIdentity: candidate.identity,
    actingName: candidate.name,
    pending: false,
  };
}

async function vacatePresidentAndSeatSuccessor(
  tx: Db,
  motion: { id: string; targetIdentity: string },
  cause: "recall" | "impeachment",
  now: Date,
  currentTurn: number,
  civilDate: string
): Promise<{ removed: boolean; succession?: TerenaRecallSuccession }> {
  const office = await loadPresidentOffice(tx);
  if (!office) return { removed: false };
  const currentIdentity = holderIdentityOf(office);
  if (currentIdentity !== motion.targetIdentity) return { removed: false };
  if (
    office.isActing &&
    office.terenaActingService &&
    !office.terenaActingService.endedAt &&
    office.terenaActingService.holderIdentity === currentIdentity
  ) {
    await restoreTerenaActingDuties(tx, now);
  }
  if (office.nppId) {
    await nppsCollection(tx).updateOne(
      { _id: office.nppId, "currentOffice.type": "president" },
      { $set: { currentOffice: null, updatedAt: now } }
    );
  } else if (office.characterId) {
    await charactersCollection(tx).updateOne(
      { _id: office.characterId, "currentOffice.type": "president" },
      { $set: { currentOffice: null, updatedAt: now } }
    );
  }
  const vacated = await electedOfficialsCollection(tx).updateOne(
    { _id: office._id, countryId: "TER", officeType: "president" },
    {
      $set: {
        characterId: null,
        nppId: null,
        isNPP: false,
        isActing: false,
        vacatedAt: now,
        vacancyReason: cause,
        updatedAt: now,
      },
      $unset: {
        terenaActingService: "",
        terenaDutySuspension: "",
        terenaPresidentialVacancy: "",
        terenaAccountabilityVacancy: "",
        characterName: "",
        party: "",
      },
    }
  );
  if (vacated.matchedCount !== 1) throw new Error("Presidential removal custody changed");
  await scheduleTerenaSpecialPresidentialElection(tx, {
    office,
    cause,
    civilDate,
    turn: currentTurn,
    originReceiptId: motion.id,
    now,
  });
  const succession = await seatActingSuccessor(
    tx,
    office,
    motion.targetIdentity,
    motion.id,
    now,
    currentTurn,
    civilDate
  );
  return { removed: true, succession };
}

async function loadActiveNpps(
  tx: Db
): Promise<{ id: string; party: string; stance: { economic: number; social: number } | null }[]> {
  const rows = await nppsCollection(tx)
    .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1, policies: 1 } })
    .toArray();
  return rows.map((row) => ({
    id: `npp:${row._id.toHexString()}`,
    party: row.party ?? "independent",
    stance: stanceOfPolicies(row.policies),
  }));
}

export async function processTerenaAccountabilityLifecycle(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaAccountabilityLifecycleResult> {
  if (!validAccountabilityTime(now, currentTurn)) {
    throw new Error("Invalid Terena accountability lifecycle turn");
  }
  const run = db.client
    ? withSessionDb
    : async <T>(_db: Db, work: (tx: Db) => Promise<T>) => work(db);
  return run(db, async (tx) => {
    const result = zeroResult();
    const state = await readAccountabilityState(tx);
    if (
      state.recalls.length === 0 &&
      state.impeachments.length === 0 &&
      state.emergencies.length === 0
    ) {
      return result;
    }
    const hasOpenRecall = state.recalls.some(
      (row) => row.status === "assembly_vote" || row.status === "national_vote"
    );
    const hasOpenImpeachment = state.impeachments.some(
      (row) => row.status === "assembly_vote" || row.status === "court"
    );
    const hasOpenEmergency = state.emergencies.some(
      (row) => row.status === "pending_confirmation" || row.status === "active"
    );
    const hasPendingSuccession = [...state.recalls, ...state.impeachments].some(
      (row) => row.status === "removed" && row.succession?.pending
    );
    if (!hasOpenRecall && !hasOpenImpeachment && !hasOpenEmergency && !hasPendingSuccession) {
      return result;
    }
    const civilDate = await accountabilityCivilDate(tx, now, currentTurn);
    const [roster, president, cases] = await Promise.all([
      loadTerenaAssemblyRoster(tx),
      loadPresidentOffice(tx),
      readJudicialCases(tx),
    ]);
    const caseById = new Map(cases.map((row) => [row.id, row]));
    const profiles = await loadNppProfiles(tx, roster);
    const leaderStance = await loadLeaderStance(tx, president);
    let activeNpps: Awaited<ReturnType<typeof loadActiveNpps>> | null = null;

    for (const motion of state.recalls) {
      if (motion.status === "assembly_vote") {
        const currentIdentity = president ? holderIdentityOf(president) : null;
        if (!president || currentIdentity !== motion.targetIdentity) {
          motion.status = "cancelled";
          motion.resolvedTurn = currentTurn;
          logHistory(
            state,
            "recall_cancelled",
            motion.id,
            currentTurn,
            now,
            `Recall referral against ${motion.targetName} ended because the office changed.`
          );
          continue;
        }
        result.npcVotesCast += castRecallAssemblyNpcVotes({
          roster,
          profiles,
          votes: motion.assemblyVotes,
          motion,
          leaderStance,
          currentTurn,
        });
        const shouldResolve =
          currentTurn >= motion.assemblyVotingEndsTurn ||
          allEligibleVoted(roster, motion.assemblyVotes);
        if (!shouldResolve) continue;
        const tally = tallyTerenaWeightedVotes({
          voterSeats: roster.voterSeats,
          votes: motion.assemblyVotes,
          seatsRequired: terenaRecallSeatsRequired(roster.totalSeats),
        });
        motion.assemblyTally = tally;
        result.recallAssemblyResolved += 1;
        if (tally.thresholdMet) {
          const timeline = terenaRecallNationalVoteTimeline(currentTurn);
          motion.status = "national_vote";
          motion.nationalVoteStartsTurn = timeline.votingStartsTurn;
          motion.nationalVoteEndsTurn = timeline.votingEndsTurn;
          motion.nationalVotes = motion.nationalVotes ?? {};
          logHistory(
            state,
            "recall_referred",
            motion.id,
            currentTurn,
            now,
            `The Assembly referred the recall of ${motion.targetName} to a national vote with ${tally.seatsFor} of ${tally.totalSeats} seats.`
          );
        } else {
          motion.status = "failed";
          motion.resolvedTurn = currentTurn;
          motion.retryAfterTurn = terenaRecallRetryAfterTurn(currentTurn);
          logHistory(
            state,
            "recall_failed",
            motion.id,
            currentTurn,
            now,
            `The Assembly did not refer the recall of ${motion.targetName}; ${tally.seatsFor} of ${tally.seatsRequired} required seats voted to refer.`
          );
        }
      } else if (motion.status === "national_vote") {
        const currentIdentity = president ? holderIdentityOf(president) : null;
        if (!president || currentIdentity !== motion.targetIdentity) {
          motion.status = "cancelled";
          motion.resolvedTurn = currentTurn;
          logHistory(
            state,
            "recall_cancelled",
            motion.id,
            currentTurn,
            now,
            `The national recall vote on ${motion.targetName} ended because the office changed.`
          );
          continue;
        }
        const starts = motion.nationalVoteStartsTurn ?? currentTurn;
        const ends = motion.nationalVoteEndsTurn ?? starts + 6;
        if (currentTurn < starts) continue;
        motion.nationalVotes = motion.nationalVotes ?? {};
        if (currentTurn <= ends) {
          activeNpps = activeNpps ?? (await loadActiveNpps(tx));
          for (const npp of activeNpps) {
            if (npp.id === motion.targetIdentity) continue;
            if (motion.nationalVotes[npp.id]) continue;
            const choice: TerenaRecallNationalChoice = terenaRecallNationalNppChoice({
              nppParty: npp.party,
              leaderParty: motion.targetParty ?? null,
              nppStance: npp.stance,
              presidentStance: leaderStance,
              publicApproval: null,
            });
            motion.nationalVotes[npp.id] = { choice, castTurn: currentTurn };
            result.npcVotesCast += 1;
          }
        }
        if (currentTurn < ends) continue;
        const nationalTally = tallyTerenaRecallNationalVote(motion.nationalVotes);
        motion.nationalTally = nationalTally;
        result.recallNationalResolved += 1;
        motion.resolvedTurn = currentTurn;
        if (nationalTally.approved) {
          const removal = await vacatePresidentAndSeatSuccessor(
            tx,
            motion,
            "recall",
            now,
            currentTurn,
            civilDate
          );
          motion.status = "removed";
          motion.certifiedTurn = currentTurn;
          motion.certifiedDate = civilDate;
          motion.succession = removal.succession ?? {
            actingIdentity: null,
            actingName: null,
            pending: true,
          };
          if (removal.removed) result.recallsRemoved += 1;
          logHistory(
            state,
            "recall_removed",
            motion.id,
            currentTurn,
            now,
            `National voters recalled ${motion.targetName} with ${nationalTally.removeVotes} removal votes to ${nationalTally.retainVotes} retention votes.`
          );
        } else {
          motion.status = "retained";
          motion.retryAfterTurn = terenaRecallRetryAfterTurn(currentTurn);
          logHistory(
            state,
            "recall_retained",
            motion.id,
            currentTurn,
            now,
            `National voters retained ${motion.targetName} with ${nationalTally.retainVotes} retention votes to ${nationalTally.removeVotes} removal votes.`
          );
        }
      }
    }

    for (const motion of state.impeachments) {
      const office = impeachmentOffice(motion);
      if (motion.status === "assembly_vote") {
        const held =
          office === "president"
            ? !!president && holderIdentityOf(president) === motion.targetIdentity
            : await impeachmentTargetStillHeld(tx, motion);
        if (!held) {
          motion.status = "cancelled";
          motion.resolvedTurn = currentTurn;
          logHistory(
            state,
            "impeachment_cancelled",
            motion.id,
            currentTurn,
            now,
            `Impeachment proceedings against ${motion.targetName} ended because the office changed.`
          );
          continue;
        }
        const targetStance =
          office === "president"
            ? leaderStance
            : await loadStanceForIdentity(tx, motion.targetIdentity);
        result.npcVotesCast += castImpeachmentAssemblyNpcVotes({
          roster,
          profiles,
          votes: motion.assemblyVotes,
          motion,
          leaderStance: targetStance,
          currentTurn,
        });
        const shouldResolve =
          currentTurn >= motion.assemblyVotingEndsTurn ||
          allEligibleVoted(roster, motion.assemblyVotes);
        if (!shouldResolve) continue;
        const tally = tallyTerenaWeightedVotes({
          voterSeats: roster.voterSeats,
          votes: motion.assemblyVotes,
          seatsRequired: terenaImpeachmentSeatsRequired(roster.totalSeats),
        });
        motion.assemblyTally = tally;
        result.impeachmentAssemblyResolved += 1;
        if (tally.thresholdMet) {
          motion.status = "court";
          motion.chargedTurn = currentTurn;
          const caseId = motion.id;
          const filed = await fileTerenaConstitutionalCase(tx, {
            caseId,
            title: `Impeachment of ${motion.targetName}`,
            kind: "impeachment",
            ground: "manifest",
            challengedType: "official",
            challengedId: motion.targetIdentity,
            filedBy: "National Assembly",
            question: `Did ${motion.targetName} commit grave constitutional misconduct warranting removal from office?`,
            turn: currentTurn,
            date: civilDate,
            now,
          });
          if (!filed.ok) {
            throw new Error(`Impeachment Court filing failed: ${filed.error}`);
          }
          result.courtCasesFiled += 1;
          result.impeachmentsCharged += 1;
          motion.caseId = filed.legalCase.id;
          logHistory(
            state,
            "impeachment_charged",
            motion.id,
            currentTurn,
            now,
            `The Assembly impeached ${motion.targetName} with ${tally.seatsFor} of ${tally.totalSeats} seats and referred the charge to the Constitutional Court.`
          );
        } else {
          motion.status = "failed";
          motion.resolvedTurn = currentTurn;
          motion.retryAfterTurn = terenaImpeachmentRetryAfterTurn(currentTurn);
          logHistory(
            state,
            "impeachment_failed",
            motion.id,
            currentTurn,
            now,
            `The Assembly did not impeach ${motion.targetName}; ${tally.seatsFor} of ${tally.seatsRequired} required seats voted to charge.`
          );
        }
      } else if (motion.status === "court") {
        const legalCase = caseById.get(motion.caseId ?? motion.id);
        if (!legalCase) {
          motion.status = "cancelled";
          motion.resolvedTurn = currentTurn;
          logHistory(
            state,
            "impeachment_cancelled",
            motion.id,
            currentTurn,
            now,
            `Impeachment proceedings against ${motion.targetName} ended because the Court case was absent.`
          );
          continue;
        }
        if (office !== "president" && !(await impeachmentTargetStillHeld(tx, motion))) {
          motion.status = "cancelled";
          motion.resolvedTurn = currentTurn;
          logHistory(
            state,
            "impeachment_cancelled",
            motion.id,
            currentTurn,
            now,
            `Impeachment proceedings against ${motion.targetName} ended because the office changed.`
          );
          continue;
        }
        if (legalCase.status !== "decided") continue;
        motion.resolvedTurn = currentTurn;
        motion.certifiedTurn = currentTurn;
        motion.certifiedDate = civilDate;
        motion.courtDecision = legalCase.decision ?? legalCase.outcome?.decision ?? "uphold";
        result.impeachmentsResolved += 1;
        if (legalCase.outcome?.invalidatesChallengedAct === true) {
          if (office === "president") {
            const removal = await vacatePresidentAndSeatSuccessor(
              tx,
              motion,
              "impeachment",
              now,
              currentTurn,
              civilDate
            );
            motion.status = "removed";
            motion.succession = removal.succession ?? {
              actingIdentity: null,
              actingName: null,
              pending: true,
            };
            if (removal.removed) result.impeachmentsRemoved += 1;
          } else {
            const removed =
              office === "minister"
                ? await removeImpeachedMinister(tx, motion, now)
                : await removeImpeachedSpeaker(tx, motion, now);
            motion.status = "removed";
            if (removed) result.impeachmentsRemoved += 1;
          }
          logHistory(
            state,
            "impeachment_removed",
            motion.id,
            currentTurn,
            now,
            `The Constitutional Court removed ${motion.targetName} from office after the Assembly impeachment.`
          );
        } else {
          motion.status = "retained";
          logHistory(
            state,
            "impeachment_retained",
            motion.id,
            currentTurn,
            now,
            `The Constitutional Court did not remove ${motion.targetName} from office.`
          );
        }
      }
    }

    for (const emergency of state.emergencies) {
      if (emergency.status !== "pending_confirmation" && emergency.status !== "active") continue;
      const review = await ensureEmergencyCourtCase(
        tx,
        emergency,
        currentTurn,
        civilDate,
        now,
        caseById
      );
      if (review.filed) result.courtCasesFiled += 1;
      const legalCase = emergency.courtCaseId
        ? caseById.get(emergency.courtCaseId)
        : review.legalCase;
      if (legalCase?.status === "decided") {
        emergency.courtDecision =
          legalCase.decision ?? legalCase.outcome?.decision ?? emergency.courtDecision ?? "uphold";
        if (legalCase.outcome?.invalidatesChallengedAct === true) {
          emergency.status = "annulled";
          emergency.resolvedTurn = currentTurn;
          emergency.resolvedDate = civilDate;
          for (const open of emergency.assemblyMotions) {
            if (open.status === "open") {
              open.status = "cancelled";
              open.resolvedTurn = currentTurn;
            }
          }
          result.emergenciesResolved += 1;
          logHistory(
            state,
            "emergency_annulled",
            emergency.id,
            currentTurn,
            now,
            `The Constitutional Court annulled the emergency declared on ${emergency.declaredDate}.`
          );
          continue;
        }
      }
      for (const motion of emergency.assemblyMotions) {
        if (motion.status !== "open") continue;
        if (motion.kind === "terminate" && !emergency.rule.assemblyMayTerminate) {
          motion.status = "cancelled";
          motion.resolvedTurn = currentTurn;
          continue;
        }
        result.npcVotesCast += castEmergencyNpcVotes({
          roster,
          profiles,
          emergency,
          kind: motion.kind,
          requestedExtensionDays: motion.requestedExtensionDays,
          votes: motion.votes,
          leaderStance,
          currentTurn,
        });
        const shouldResolve =
          currentTurn >= motion.votingEndsTurn || allEligibleVoted(roster, motion.votes);
        if (!shouldResolve) continue;
        const tally = tallyTerenaWeightedVotes({
          voterSeats: roster.voterSeats,
          votes: motion.votes,
          seatsRequired: terenaEmergencyAssemblySeatsRequired(roster.totalSeats),
        });
        motion.tally = tally;
        motion.resolvedTurn = currentTurn;
        motion.status = tally.thresholdMet ? "approved" : "rejected";
        result.emergencyMotionsResolved += 1;
        if (motion.kind === "confirm") {
          if (tally.thresholdMet) {
            emergency.status = "active";
            const initialTurns = Math.max(
              1,
              terenaEmergencyDelayTurns(emergency.rule.initialDurationDays)
            );
            emergency.currentExpiresTurn = Math.max(
              emergency.currentExpiresTurn,
              currentTurn + initialTurns
            );
            logHistory(
              state,
              "emergency_confirmed",
              emergency.id,
              currentTurn,
              now,
              `The Assembly confirmed the emergency with ${tally.seatsFor} of ${tally.totalSeats} seats.`
            );
          } else {
            emergency.status = "terminated";
            emergency.resolvedTurn = currentTurn;
            emergency.resolvedDate = civilDate;
            for (const open of emergency.assemblyMotions) {
              if (open.status === "open") {
                open.status = "cancelled";
                open.resolvedTurn = currentTurn;
              }
            }
            result.emergenciesResolved += 1;
            logHistory(
              state,
              "emergency_rejected",
              emergency.id,
              currentTurn,
              now,
              `The Assembly did not confirm the emergency; ${tally.seatsFor} of ${tally.seatsRequired} required seats supported confirmation.`
            );
          }
        } else if (motion.kind === "extend") {
          if (tally.thresholdMet) {
            const days =
              motion.requestedExtensionDays ?? Math.min(30, emergency.rule.renewalPeriodDays ?? 30);
            const newExpiresTurn =
              Math.max(emergency.currentExpiresTurn, currentTurn) +
              Math.max(1, terenaEmergencyDelayTurns(days));
            emergency.currentExpiresTurn = newExpiresTurn;
            emergency.extensions.push({ approvedTurn: currentTurn, days, newExpiresTurn });
            logHistory(
              state,
              "emergency_extended",
              emergency.id,
              currentTurn,
              now,
              `The Assembly approved a ${days}-day emergency extension through turn ${newExpiresTurn}.`
            );
          }
        } else if (motion.kind === "terminate" && tally.thresholdMet) {
          emergency.status = "terminated";
          emergency.resolvedTurn = currentTurn;
          emergency.resolvedDate = civilDate;
          for (const open of emergency.assemblyMotions) {
            if (open.status === "open") {
              open.status = "cancelled";
              open.resolvedTurn = currentTurn;
            }
          }
          result.emergenciesResolved += 1;
          logHistory(
            state,
            "emergency_terminated",
            emergency.id,
            currentTurn,
            now,
            `The Assembly terminated the emergency with ${tally.seatsFor} of ${tally.totalSeats} seats.`
          );
        }
      }
      if (emergency.status === "pending_confirmation") {
        const deadlinePassed =
          emergency.confirmationDeadlineTurn !== null &&
          currentTurn > emergency.confirmationDeadlineTurn;
        if (deadlinePassed || currentTurn > emergency.currentExpiresTurn) {
          emergency.status = "expired";
          emergency.resolvedTurn = currentTurn;
          emergency.resolvedDate = civilDate;
          for (const open of emergency.assemblyMotions) {
            if (open.status === "open") {
              open.status = "cancelled";
              open.resolvedTurn = currentTurn;
            }
          }
          result.emergenciesResolved += 1;
          logHistory(
            state,
            "emergency_expired",
            emergency.id,
            currentTurn,
            now,
            `The emergency declared on ${emergency.declaredDate} expired without Assembly confirmation.`
          );
        }
      } else if (emergency.status === "active" && currentTurn > emergency.currentExpiresTurn) {
        emergency.status = "expired";
        emergency.resolvedTurn = currentTurn;
        emergency.resolvedDate = civilDate;
        for (const open of emergency.assemblyMotions) {
          if (open.status === "open") {
            open.status = "cancelled";
            open.resolvedTurn = currentTurn;
          }
        }
        result.emergenciesResolved += 1;
        logHistory(
          state,
          "emergency_expired",
          emergency.id,
          currentTurn,
          now,
          `The emergency declared on ${emergency.declaredDate} expired at the end of its approved period.`
        );
      }
    }

    const pendingOffice = await loadPresidentOffice(tx);
    for (const motion of [...state.recalls, ...state.impeachments]) {
      if (motion.status !== "removed" || !motion.succession?.pending) continue;
      if (!pendingOffice) continue;
      if (holderIdentityOf(pendingOffice)) {
        motion.succession = {
          actingIdentity: holderIdentityOf(pendingOffice),
          actingName: pendingOffice.characterName ?? "Terena official",
          pending: false,
        };
        continue;
      }
      const succession = await seatActingSuccessor(
        tx,
        pendingOffice,
        motion.targetIdentity,
        motion.id,
        now,
        currentTurn,
        civilDate
      );
      if (!succession.pending) {
        motion.succession = succession;
        result.successionSeated += 1;
        logHistory(
          state,
          "succession_seated",
          motion.id,
          currentTurn,
          now,
          `Acting presidential authority passed to ${succession.actingName}.`
        );
      }
    }

    await writeAccountabilityState(tx, state, now);
    return result;
  });
}
