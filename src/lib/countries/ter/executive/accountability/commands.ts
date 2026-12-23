/**
 * Terena constitutional accountability commands.
 *
 * Each command runs in one atomic transaction with server-side eligibility
 * checks. Human votes are written once and are never overwritten or fabricated
 * by the autonomous NPC lifecycle.
 */
import { ObjectId, type Db } from "mongodb";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { fileTerenaConstitutionalCase } from "../../judicial";
import { loadTerenaAssemblyRoster } from "../censure/shared";
import {
  accountabilityCivilDate,
  accountabilityId,
  holderIdentityOf,
  loadOperativeEmergencyRule,
  loadPresidentOffice,
  loadTerenaImpeachmentTarget,
  loadTerenaImpeachmentTargets,
  readAccountabilityState,
  validAccountabilityTime,
  writeAccountabilityState,
} from "./shared";
import {
  terenaEmergencyExtensionDaysAllowed,
  terenaEmergencyMotionWindow,
  terenaEmergencySchedule,
  terenaImpeachmentAssemblyTimeline,
  terenaRecallReferralTimeline,
  type TerenaAccountabilityChoice,
  type TerenaAccountabilityHistoryEntry,
  type TerenaAccountabilityState,
  type TerenaAccountabilityVote,
  type TerenaEmergencyDeclaration,
  type TerenaImpeachableOffice,
  type TerenaImpeachmentMotion,
  type TerenaRecallMotion,
  type TerenaRecallNationalChoice,
} from "./rules";

export interface TerenaAccountabilityCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function history(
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

function validChoice(choice: string): choice is TerenaAccountabilityChoice {
  return choice === "for" || choice === "against" || choice === "abstain";
}

function validNationalChoice(choice: string): choice is TerenaRecallNationalChoice {
  return choice === "remove" || choice === "retain" || choice === "abstain";
}

async function seatedAssemblyMember(
  tx: Db,
  characterId: ObjectId
): Promise<{ identity: string; name: string; party?: string } | null> {
  const roster = await loadTerenaAssemblyRoster(tx);
  const entry = roster.byIdentity.get(`player:${characterId.toHexString()}`);
  if (!entry || entry.kind !== "human" || entry.eligibleSeats < 1) return null;
  return {
    identity: entry.identity,
    name: entry.name,
    ...(entry.party && entry.party !== "independent" ? { party: entry.party } : {}),
  };
}

async function currentPresident(tx: Db) {
  const office = await loadPresidentOffice(tx);
  if (!office) return null;
  const identity = holderIdentityOf(office);
  if (!identity) return null;
  return { office, identity };
}

function openRecall(state: TerenaAccountabilityState): TerenaRecallMotion | undefined {
  return state.recalls.find(
    (row) => row.status === "assembly_vote" || row.status === "national_vote"
  );
}

function openImpeachment(state: TerenaAccountabilityState): TerenaImpeachmentMotion | undefined {
  return state.impeachments.find((row) => row.status === "assembly_vote" || row.status === "court");
}

function activeEmergency(state: TerenaAccountabilityState): TerenaEmergencyDeclaration | undefined {
  return state.emergencies.find(
    (row) => row.status === "pending_confirmation" || row.status === "active"
  );
}

function voteResult(
  votes: Record<string, TerenaAccountabilityVote>,
  identity: string,
  choice: TerenaAccountabilityChoice,
  currentTurn: number
): TerenaAccountabilityCommandResult {
  const existing = votes[identity];
  if (existing) {
    if (existing.choice === choice) {
      return { status: 200, body: { recorded: false } };
    }
    return { status: 409, body: { error: "A vote is already recorded for this ballot." } };
  }
  votes[identity] = { choice, castTurn: currentTurn };
  return { status: 200, body: { recorded: true } };
}

export async function fileTerenaRecallReferral(
  db: Db,
  input: { characterId: ObjectId; now: Date; currentTurn: number }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid recall filing time." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const filer = await seatedAssemblyMember(tx, input.characterId);
    if (!filer) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may file recall." },
      };
    }
    const president = await currentPresident(tx);
    if (!president) {
      return { status: 409, body: { error: "The presidency is vacant." } };
    }
    const state = await readAccountabilityState(tx);
    const existing = openRecall(state);
    if (existing) {
      return {
        status: 409,
        body: {
          error: "A presidential recall is already before the Assembly or the voters.",
          motionId: existing.id,
        },
      };
    }
    const cooldown = state.recalls.find(
      (row) =>
        row.targetIdentity === president.identity &&
        typeof row.retryAfterTurn === "number" &&
        row.retryAfterTurn > input.currentTurn
    );
    if (cooldown?.retryAfterTurn) {
      return {
        status: 409,
        body: {
          error: `The Assembly may not start another recall against this President until turn ${cooldown.retryAfterTurn}.`,
          retryAfterTurn: cooldown.retryAfterTurn,
        },
      };
    }
    const timeline = terenaRecallReferralTimeline(input.currentTurn);
    const motionId = accountabilityId();
    const motion: TerenaRecallMotion = {
      id: motionId,
      targetOfficeId: president.office._id.toHexString(),
      targetIdentity: president.identity,
      targetName: president.office.characterName ?? "President",
      ...(president.office.party ? { targetParty: president.office.party } : {}),
      filedByCharacterId: input.characterId.toHexString(),
      filedByName: filer.name,
      filedTurn: input.currentTurn,
      status: "assembly_vote",
      assemblyVotingEndsTurn: timeline.votingEndsTurn,
      assemblyVotes: {},
    };
    state.recalls.push(motion);
    history(
      state,
      "recall_filed",
      motionId,
      input.currentTurn,
      input.now,
      `${filer.name} filed a presidential recall referral against ${motion.targetName}.`
    );
    await writeAccountabilityState(tx, state, input.now);
    return {
      status: 201,
      body: { motionId, votingEndsTurn: motion.assemblyVotingEndsTurn },
    };
  });
}

export async function castTerenaRecallAssemblyVote(
  db: Db,
  input: {
    characterId: ObjectId;
    motionId: string;
    choice: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn) || !validChoice(input.choice)) {
    return { status: 400, body: { error: "Invalid recall Assembly vote." } };
  }
  const choice = input.choice;
  return withAtomicStatusResult(db, async (tx) => {
    const voter = await seatedAssemblyMember(tx, input.characterId);
    if (!voter) {
      return { status: 403, body: { error: "Only a seated Assembly member may vote on recall." } };
    }
    const state = await readAccountabilityState(tx);
    const motion = state.recalls.find((row) => row.id === input.motionId);
    if (!motion) return { status: 404, body: { error: "Recall referral not found." } };
    if (motion.status !== "assembly_vote") {
      return { status: 409, body: { error: "Assembly voting on this recall is closed." } };
    }
    if (input.currentTurn > motion.assemblyVotingEndsTurn) {
      return { status: 409, body: { error: "Assembly voting on this recall has ended." } };
    }
    const result = voteResult(motion.assemblyVotes, voter.identity, choice, input.currentTurn);
    if (result.status !== 200) return result;
    await writeAccountabilityState(tx, state, input.now);
    return result;
  });
}

export async function castTerenaRecallNationalVote(
  db: Db,
  input: {
    characterId: ObjectId;
    motionId: string;
    choice: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (
    !validAccountabilityTime(input.now, input.currentTurn) ||
    !validNationalChoice(input.choice)
  ) {
    return { status: 400, body: { error: "Invalid national recall vote." } };
  }
  const choice = input.choice;
  return withAtomicStatusResult(db, async (tx) => {
    const character = await charactersCollection(tx).findOne(
      { _id: input.characterId, countryId: "TER" },
      { projection: { _id: 1 } }
    );
    if (!character) {
      return { status: 403, body: { error: "Only a Terena voter may vote in a national recall." } };
    }
    const state = await readAccountabilityState(tx);
    const motion = state.recalls.find((row) => row.id === input.motionId);
    if (!motion) return { status: 404, body: { error: "Recall motion not found." } };
    if (motion.status !== "national_vote") {
      return { status: 409, body: { error: "The national recall vote is not open." } };
    }
    const starts = motion.nationalVoteStartsTurn ?? 0;
    const ends = motion.nationalVoteEndsTurn ?? 0;
    if (input.currentTurn < starts || input.currentTurn > ends) {
      return {
        status: 409,
        body: { error: "The national recall vote is outside its voting window." },
      };
    }
    const identity = `player:${input.characterId.toHexString()}`;
    const votes = (motion.nationalVotes = motion.nationalVotes ?? {});
    const existing = votes[identity];
    if (existing) {
      if (existing.choice === choice) return { status: 200, body: { recorded: false } };
      return { status: 409, body: { error: "A vote is already recorded for this ballot." } };
    }
    votes[identity] = { choice, castTurn: input.currentTurn };
    await writeAccountabilityState(tx, state, input.now);
    return { status: 200, body: { recorded: true } };
  });
}

export async function fileTerenaImpeachment(
  db: Db,
  input: {
    characterId: ObjectId;
    targetOffice?: TerenaImpeachableOffice;
    targetOfficeId?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid impeachment filing time." } };
  }
  const targetOffice = input.targetOffice ?? "president";
  if (targetOffice !== "president" && !input.targetOfficeId) {
    return { status: 400, body: { error: "Choose the constitutional officer to impeach." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const filer = await seatedAssemblyMember(tx, input.characterId);
    if (!filer) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may file impeachment." },
      };
    }
    const target =
      targetOffice === "president" && !input.targetOfficeId
        ? ((await loadTerenaImpeachmentTargets(tx)).find((row) => row.office === "president") ??
          null)
        : await loadTerenaImpeachmentTarget(tx, targetOffice, input.targetOfficeId ?? "");
    if (!target) {
      return {
        status: 409,
        body: { error: "That constitutional officer does not currently hold office." },
      };
    }
    const state = await readAccountabilityState(tx);
    const existing = openImpeachment(state);
    if (existing) {
      return {
        status: 409,
        body: {
          error: "An impeachment proceeding is already before the Assembly or the Court.",
          motionId: existing.id,
        },
      };
    }
    const cooldown = state.impeachments.find(
      (row) =>
        row.targetIdentity === target.identity &&
        typeof row.retryAfterTurn === "number" &&
        row.retryAfterTurn > input.currentTurn
    );
    if (cooldown?.retryAfterTurn) {
      return {
        status: 409,
        body: {
          error: `The Assembly may not start another impeachment against this official until turn ${cooldown.retryAfterTurn}.`,
          retryAfterTurn: cooldown.retryAfterTurn,
        },
      };
    }
    const timeline = terenaImpeachmentAssemblyTimeline(input.currentTurn);
    const motionId = accountabilityId();
    const motion: TerenaImpeachmentMotion = {
      id: motionId,
      targetOfficeId: target.officeId,
      targetOffice,
      targetOfficeLabel: target.officeLabel,
      targetIdentity: target.identity,
      targetName: target.name,
      ...(target.party ? { targetParty: target.party } : {}),
      filedByCharacterId: input.characterId.toHexString(),
      filedByName: filer.name,
      filedTurn: input.currentTurn,
      status: "assembly_vote",
      assemblyVotingEndsTurn: timeline.votingEndsTurn,
      assemblyVotes: {},
    };
    state.impeachments.push(motion);
    history(
      state,
      "impeachment_filed",
      motionId,
      input.currentTurn,
      input.now,
      `${filer.name} filed impeachment charges against ${target.officeLabel} ${target.name}.`
    );
    await writeAccountabilityState(tx, state, input.now);
    return {
      status: 201,
      body: { motionId, votingEndsTurn: motion.assemblyVotingEndsTurn },
    };
  });
}

export async function castTerenaImpeachmentAssemblyVote(
  db: Db,
  input: {
    characterId: ObjectId;
    motionId: string;
    choice: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn) || !validChoice(input.choice)) {
    return { status: 400, body: { error: "Invalid impeachment Assembly vote." } };
  }
  const choice = input.choice;
  return withAtomicStatusResult(db, async (tx) => {
    const voter = await seatedAssemblyMember(tx, input.characterId);
    if (!voter) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member may vote on impeachment." },
      };
    }
    const state = await readAccountabilityState(tx);
    const motion = state.impeachments.find((row) => row.id === input.motionId);
    if (!motion) return { status: 404, body: { error: "Impeachment motion not found." } };
    if (motion.status !== "assembly_vote") {
      return { status: 409, body: { error: "Assembly voting on this impeachment is closed." } };
    }
    if (input.currentTurn > motion.assemblyVotingEndsTurn) {
      return { status: 409, body: { error: "Assembly voting on this impeachment has ended." } };
    }
    const result = voteResult(motion.assemblyVotes, voter.identity, choice, input.currentTurn);
    if (result.status !== 200) return result;
    await writeAccountabilityState(tx, state, input.now);
    return result;
  });
}

export async function declareTerenaEmergency(
  db: Db,
  input: {
    characterId?: ObjectId;
    actorIdentity?: string;
    reason: string;
    scope?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid emergency declaration time." } };
  }
  const reason = input.reason?.trim().slice(0, 500);
  if (!reason) return { status: 400, body: { error: "An emergency declaration needs a reason." } };
  const scope = input.scope?.trim().slice(0, 300) || undefined;
  const actorIdentity =
    input.actorIdentity ?? (input.characterId ? `player:${input.characterId.toHexString()}` : null);
  if (!actorIdentity) return { status: 400, body: { error: "A declaring President is required." } };
  return withAtomicStatusResult(db, async (tx) => {
    const president = await currentPresident(tx);
    if (!president || president.identity !== actorIdentity) {
      return {
        status: 403,
        body: { error: "Only the seated President may declare an emergency." },
      };
    }
    const state = await readAccountabilityState(tx);
    const existing = activeEmergency(state);
    if (existing) {
      return {
        status: 409,
        body: {
          error: "A national emergency is already pending or active.",
          emergencyId: existing.id,
        },
      };
    }
    const civilDate = await accountabilityCivilDate(tx, input.now, input.currentTurn);
    const rule = await loadOperativeEmergencyRule(tx);
    if (rule.declaredBy !== "president") {
      return {
        status: 409,
        body: { error: "The constitutional order requires the Assembly to declare emergencies." },
      };
    }
    const schedule = terenaEmergencySchedule(input.currentTurn, rule);
    const emergencyId = accountabilityId();
    const motionId = accountabilityId();
    const emergency: TerenaEmergencyDeclaration = {
      id: emergencyId,
      declaredByIdentity: actorIdentity,
      declaredByName: president.office.characterName ?? "President",
      ...(president.office.party ? { declaredParty: president.office.party } : {}),
      declaredTurn: input.currentTurn,
      declaredDate: civilDate,
      reason,
      ...(scope ? { scope } : {}),
      rule,
      confirmationDeadlineTurn: schedule.confirmationDeadlineTurn,
      initialExpiresTurn: schedule.initialExpiresTurn,
      currentExpiresTurn: schedule.initialExpiresTurn,
      extensions: [],
      assemblyMotions: rule.confirmationRequired
        ? [
            {
              id: motionId,
              kind: "confirm",
              openedTurn: input.currentTurn,
              votingEndsTurn: schedule.confirmationVoteEndsTurn,
              votes: {},
              status: "open",
            },
          ]
        : [],
      status: rule.confirmationRequired ? "pending_confirmation" : "active",
    };
    if (rule.courtReviewRequired) {
      const filed = await fileTerenaConstitutionalCase(tx, {
        caseId: emergencyId,
        title: `Expedited review of emergency declared on ${civilDate}`,
        kind: "emergency_review",
        ground: "proportionality",
        challengedType: "emergency",
        challengedId: emergencyId,
        filedBy: emergency.declaredByName,
        question:
          "Are the emergency measures necessary, proportionate and temporary under Article X?",
        turn: input.currentTurn,
        date: civilDate,
        now: input.now,
      });
      if (!filed.ok) {
        return {
          status: 500,
          body: { error: `Emergency Court review could not be filed: ${filed.error}` },
        };
      }
      emergency.courtCaseId = filed.legalCase.id;
    }
    state.emergencies.push(emergency);
    history(
      state,
      "emergency_declared",
      emergencyId,
      input.currentTurn,
      input.now,
      `The President declared a national emergency: ${reason}`
    );
    await writeAccountabilityState(tx, state, input.now);
    return {
      status: 201,
      body: {
        emergencyId,
        status: emergency.status,
        initialExpiresTurn: emergency.initialExpiresTurn,
        confirmationDeadlineTurn: emergency.confirmationDeadlineTurn,
        ...(emergency.courtCaseId ? { courtCaseId: emergency.courtCaseId } : {}),
      },
    };
  });
}

export async function requestTerenaEmergencyExtension(
  db: Db,
  input: {
    characterId?: ObjectId;
    actorIdentity?: string;
    emergencyId: string;
    days: number;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid emergency extension time." } };
  }
  const actorIdentity =
    input.actorIdentity ?? (input.characterId ? `player:${input.characterId.toHexString()}` : null);
  if (!actorIdentity) return { status: 400, body: { error: "A seated President is required." } };
  return withAtomicStatusResult(db, async (tx) => {
    const president = await currentPresident(tx);
    if (!president || president.identity !== actorIdentity) {
      return {
        status: 403,
        body: { error: "Only the seated President may request an extension." },
      };
    }
    const state = await readAccountabilityState(tx);
    const emergency = state.emergencies.find((row) => row.id === input.emergencyId);
    if (!emergency) return { status: 404, body: { error: "Emergency declaration not found." } };
    if (emergency.status !== "active") {
      return { status: 409, body: { error: "Only an active emergency may be extended." } };
    }
    if (!terenaEmergencyExtensionDaysAllowed(input.days, emergency.rule)) {
      return {
        status: 400,
        body: {
          error: `An extension must be a whole number of days from 1 through ${Math.min(30, emergency.rule.renewalPeriodDays ?? 30)}.`,
        },
      };
    }
    if (emergency.assemblyMotions.some((row) => row.kind === "extend" && row.status === "open")) {
      return {
        status: 409,
        body: { error: "An extension request is already before the Assembly." },
      };
    }
    const timeline = terenaEmergencyMotionWindow(input.currentTurn);
    const motionId = accountabilityId();
    emergency.assemblyMotions.push({
      id: motionId,
      kind: "extend",
      openedTurn: input.currentTurn,
      votingEndsTurn: timeline.votingEndsTurn,
      requestedExtensionDays: input.days,
      ...(input.characterId ? { filedByCharacterId: input.characterId.toHexString() } : {}),
      filedByName: president.office.characterName ?? "President",
      votes: {},
      status: "open",
    });
    await writeAccountabilityState(tx, state, input.now);
    return { status: 201, body: { motionId, votingEndsTurn: timeline.votingEndsTurn } };
  });
}

export async function fileTerenaEmergencyTermination(
  db: Db,
  input: { characterId: ObjectId; emergencyId: string; now: Date; currentTurn: number }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid emergency termination time." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const filer = await seatedAssemblyMember(tx, input.characterId);
    if (!filer) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may seek termination." },
      };
    }
    const state = await readAccountabilityState(tx);
    const emergency = state.emergencies.find((row) => row.id === input.emergencyId);
    if (!emergency) return { status: 404, body: { error: "Emergency declaration not found." } };
    if (emergency.status !== "pending_confirmation" && emergency.status !== "active") {
      return { status: 409, body: { error: "This emergency is no longer in force." } };
    }
    if (!emergency.rule.assemblyMayTerminate) {
      return {
        status: 409,
        body: { error: "The constitutional order does not allow Assembly termination." },
      };
    }
    if (
      emergency.assemblyMotions.some((row) => row.kind === "terminate" && row.status === "open")
    ) {
      return {
        status: 409,
        body: { error: "A termination motion is already before the Assembly." },
      };
    }
    const timeline = terenaEmergencyMotionWindow(input.currentTurn);
    const motionId = accountabilityId();
    emergency.assemblyMotions.push({
      id: motionId,
      kind: "terminate",
      openedTurn: input.currentTurn,
      votingEndsTurn: timeline.votingEndsTurn,
      filedByCharacterId: input.characterId.toHexString(),
      filedByName: filer.name,
      votes: {},
      status: "open",
    });
    await writeAccountabilityState(tx, state, input.now);
    return { status: 201, body: { motionId, votingEndsTurn: timeline.votingEndsTurn } };
  });
}

export async function castTerenaEmergencyAssemblyVote(
  db: Db,
  input: {
    characterId: ObjectId;
    emergencyId: string;
    motionId: string;
    choice: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaAccountabilityCommandResult> {
  if (!validAccountabilityTime(input.now, input.currentTurn) || !validChoice(input.choice)) {
    return { status: 400, body: { error: "Invalid emergency Assembly vote." } };
  }
  const choice = input.choice;
  return withAtomicStatusResult(db, async (tx) => {
    const voter = await seatedAssemblyMember(tx, input.characterId);
    if (!voter) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member may vote on an emergency motion." },
      };
    }
    const state = await readAccountabilityState(tx);
    const emergency = state.emergencies.find((row) => row.id === input.emergencyId);
    if (!emergency) return { status: 404, body: { error: "Emergency declaration not found." } };
    const motion = emergency.assemblyMotions.find((row) => row.id === input.motionId);
    if (!motion) return { status: 404, body: { error: "Emergency motion not found." } };
    if (motion.status !== "open") {
      return { status: 409, body: { error: "Voting on this emergency motion is closed." } };
    }
    if (input.currentTurn > motion.votingEndsTurn) {
      return { status: 409, body: { error: "Voting on this emergency motion has ended." } };
    }
    if (motion.kind === "terminate" && !emergency.rule.assemblyMayTerminate) {
      return {
        status: 409,
        body: { error: "The constitutional order does not allow Assembly termination." },
      };
    }
    const result = voteResult(motion.votes, voter.identity, choice, input.currentTurn);
    if (result.status !== 200) return result;
    await writeAccountabilityState(tx, state, input.now);
    return result;
  });
}
