import {
  countTerenaNomination,
  terenaLabourVotingRoll,
  terenaRegionalVotingRoll,
  type TerenaNominationEvidence,
} from "./nomination";

export type TerenaNominationRollKind =
  "member_union" | "member" | "supporter" | "convention" | "provincial";

export interface TerenaNominationVoter {
  identity: string;
  provinceId?: string;
  exactWeight: { numerator: string; denominator: string };
  weight?: number;
  memberWeight?: number;
  unionWeight?: number;
}

export interface TerenaNominationFrozenRoll {
  receiptId: string;
  contestReceiptId: string;
  canonicalPartyId: string;
  kind: TerenaNominationRollKind;
  frozenTurn: number;
  frozenAt: string;
  candidates: string[];
  voters: TerenaNominationVoter[];
  unrepresentedProvinces?: string[];
}

export interface TerenaNominationBallot {
  receiptId: string;
  contestReceiptId: string;
  identity: string;
  preferences: string[];
  castTurn: number;
  castAt: string;
}

export interface TerenaNominationCertification {
  receiptId: string;
  contestReceiptId: string;
  rollReceiptId: string;
  nomineeIdentity: string;
  nomineeCandidateId: string;
  certifiedTurn: number;
  certifiedAt: string;
  count: ReturnType<typeof countTerenaNomination>;
}

const IDENTITY = /^(npp|player):[a-f\d]{24}$/;
const RECEIPT = /^[a-f\d]{24}$/;

export function terenaNominationRollKind(partyId: string): TerenaNominationRollKind {
  const kind = (
    {
      PARTY_LAB: "member_union",
      PARTY_NU: "member",
      PARTY_CR: "supporter",
      PARTY_GRN: "convention",
      PARTY_RL: "provincial",
      PARTY_PM: "member",
    } as const
  )[partyId as "PARTY_LAB"];
  if (!kind) throw new Error("This canonical party has no nomination voting roll");
  return kind;
}

function distinctIdentities(input: readonly string[], label: string) {
  if (
    !input.length ||
    new Set(input).size !== input.length ||
    input.some((identity) => !IDENTITY.test(identity))
  )
    throw new Error(`Frozen nomination roll requires distinct ${label} identities`);
  return [...input].sort();
}

export function assertTerenaNominationFrozenRoll(
  roll: TerenaNominationFrozenRoll | undefined
): asserts roll is TerenaNominationFrozenRoll {
  if (!roll) throw new Error("The native nomination contest has no frozen roll");
  if (
    !RECEIPT.test(roll.receiptId) ||
    !roll.contestReceiptId ||
    !roll.canonicalPartyId ||
    roll.kind !== terenaNominationRollKind(roll.canonicalPartyId) ||
    !Number.isSafeInteger(roll.frozenTurn) ||
    roll.frozenTurn < 1 ||
    !Number.isFinite(Date.parse(roll.frozenAt)) ||
    !Array.isArray(roll.candidates) ||
    !roll.candidates.length ||
    new Set(roll.candidates).size !== roll.candidates.length ||
    roll.candidates.some((identity) => !IDENTITY.test(identity)) ||
    !Array.isArray(roll.voters) ||
    !roll.voters.length ||
    new Set(roll.voters.map((row) => row.identity)).size !== roll.voters.length ||
    roll.voters.some(
      (row) =>
        !IDENTITY.test(row.identity) ||
        !/^[1-9]\d*$/.test(row.exactWeight?.numerator ?? "") ||
        !/^[1-9]\d*$/.test(row.exactWeight?.denominator ?? "")
    )
  )
    throw new Error("Frozen nomination roll custody is invalid");
}

export function buildTerenaNominationFrozenRoll(input: {
  receiptId: string;
  contestReceiptId: string;
  canonicalPartyId: string;
  candidates: readonly string[];
  members: readonly { identity: string; provinceId: string }[];
  delegates: readonly { identity: string; provinceId: string }[];
  supporters: readonly string[];
  provinces: readonly { provinceId: string; voteStrength: number }[];
  provinceIds: readonly string[];
  turn: number;
  at: string;
}): TerenaNominationFrozenRoll {
  if (
    !RECEIPT.test(input.receiptId) ||
    !input.contestReceiptId ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    !Number.isFinite(Date.parse(input.at))
  )
    throw new Error("Frozen nomination roll requires native receipt and turn custody");
  const kind = terenaNominationRollKind(input.canonicalPartyId);
  const candidates = distinctIdentities(input.candidates, "candidate");
  const provinceIds = [...input.provinceIds];
  if (new Set(provinceIds).size !== provinceIds.length || !provinceIds.length)
    throw new Error("Frozen nomination roll requires distinct native provinces");
  let voters: TerenaNominationVoter[];
  let unrepresentedProvinces: string[] | undefined;
  if (kind === "member_union") {
    const members = distinctIdentities(
      input.members.map((row) => row.identity),
      "party member"
    );
    const delegates = distinctIdentities(
      input.delegates.map((row) => row.identity),
      "union delegate"
    );
    const roll = terenaLabourVotingRoll(members, delegates);
    voters = roll
      .map((row) => ({
        identity: row.identity,
        exactWeight: row.exactWeight,
        weight: row.weight,
        memberWeight: row.memberWeight,
        unionWeight: row.unionWeight,
      }))
      .sort((a, b) => a.identity.localeCompare(b.identity));
  } else if (kind === "supporter") {
    const supporters = distinctIdentities(input.supporters, "registered supporter");
    voters = supporters.map((identity) => ({
      identity,
      exactWeight: { numerator: "1", denominator: "1" },
      weight: 1,
    }));
  } else if (kind === "convention") {
    const delegates = distinctIdentities(
      input.delegates.map((row) => row.identity),
      "convention delegate"
    );
    const byIdentity = new Map(input.delegates.map((row) => [row.identity, row.provinceId]));
    voters = delegates.map((identity) => ({
      identity,
      ...(byIdentity.get(identity) ? { provinceId: byIdentity.get(identity) } : {}),
      exactWeight: { numerator: "1", denominator: "1" },
      weight: 1,
    }));
  } else if (kind === "provincial") {
    if (
      input.provinces.length !== provinceIds.length ||
      new Set(input.provinces.map((row) => row.provinceId)).size !== provinceIds.length ||
      input.provinces.some(
        (row) =>
          !provinceIds.includes(row.provinceId) ||
          !Number.isFinite(row.voteStrength) ||
          row.voteStrength < 0
      ) ||
      input.members.some((row) => !provinceIds.includes(row.provinceId))
    )
      throw new Error("Provincial nomination roll requires all twenty-one native provinces");
    if (
      input.delegates.some(
        (row) => !IDENTITY.test(row.identity) || !provinceIds.includes(row.provinceId)
      )
    )
      throw new Error("Provincial nomination roll requires native provincial delegates");
    const memberCounts = new Map(provinceIds.map((provinceId) => [provinceId, 0]));
    const memberIdentities = new Set(input.members.map((row) => row.identity));
    if (memberIdentities.size !== input.members.length)
      throw new Error("Provincial nomination roll requires distinct party members");
    for (const member of input.members)
      memberCounts.set(member.provinceId, (memberCounts.get(member.provinceId) ?? 0) + 1);
    if (
      input.delegates.some(
        (row) =>
          !memberIdentities.has(row.identity) ||
          input.members.find((member) => member.identity === row.identity)?.provinceId !==
            row.provinceId
      )
    )
      throw new Error("Provincial delegates must be active party members in their province");
    const result = terenaRegionalVotingRoll(
      input.provinces.map((row) => ({
        provinceId: row.provinceId,
        members: memberCounts.get(row.provinceId) ?? 0,
        voteStrength: row.voteStrength,
      })),
      input.delegates
    );
    voters = result.roll
      .map((row) => ({
        identity: row.identity,
        provinceId: row.provinceId,
        exactWeight: row.exactWeight,
      }))
      .sort((a, b) => a.identity.localeCompare(b.identity));
    unrepresentedProvinces = result.unrepresentedProvinces.map((row) => row.provinceId);
  } else {
    const members = distinctIdentities(
      input.members.map((row) => row.identity),
      "party member"
    );
    voters = members.map((identity) => ({
      identity,
      exactWeight: { numerator: "1", denominator: "1" },
      weight: 1,
    }));
  }
  const roll: TerenaNominationFrozenRoll = {
    receiptId: input.receiptId,
    contestReceiptId: input.contestReceiptId,
    canonicalPartyId: input.canonicalPartyId,
    kind,
    frozenTurn: input.turn,
    frozenAt: input.at,
    candidates,
    voters,
    ...(unrepresentedProvinces ? { unrepresentedProvinces } : {}),
  };
  assertTerenaNominationFrozenRoll(roll);
  return roll;
}

export function buildTerenaNominationBallot(input: {
  receiptId: string;
  contestReceiptId: string;
  roll: TerenaNominationFrozenRoll;
  identity: string;
  preferences: readonly string[];
  turn: number;
  at: string;
}): TerenaNominationBallot {
  assertTerenaNominationFrozenRoll(input.roll);
  if (
    !RECEIPT.test(input.receiptId) ||
    !input.contestReceiptId ||
    input.roll.contestReceiptId !== input.contestReceiptId ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < input.roll.frozenTurn ||
    !Number.isFinite(Date.parse(input.at))
  )
    throw new Error("Nomination ballot requires frozen contest and turn custody");
  if (!input.roll.voters.some((row) => row.identity === input.identity))
    throw new Error("Nomination ballot voter is outside the frozen eligible roll");
  if (
    !input.preferences.length ||
    new Set(input.preferences).size !== input.preferences.length ||
    input.preferences.some((identity) => !input.roll.candidates.includes(identity))
  )
    throw new Error("Nomination ballot requires distinct ranked frozen nominees");
  return {
    receiptId: input.receiptId,
    contestReceiptId: input.contestReceiptId,
    identity: input.identity,
    preferences: [...input.preferences],
    castTurn: input.turn,
    castAt: input.at,
  };
}

export function certifyTerenaNomination(input: {
  receiptId: string;
  contestReceiptId: string;
  roll: TerenaNominationFrozenRoll;
  evidence: readonly TerenaNominationEvidence[];
  ballots: readonly TerenaNominationBallot[];
  nominees: Readonly<Record<string, string>>;
  turn: number;
  at: string;
}): TerenaNominationCertification {
  assertTerenaNominationFrozenRoll(input.roll);
  if (
    !RECEIPT.test(input.receiptId) ||
    !input.contestReceiptId ||
    input.roll.contestReceiptId !== input.contestReceiptId ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < input.roll.frozenTurn ||
    !Number.isFinite(Date.parse(input.at))
  )
    throw new Error("Nomination certification requires frozen contest custody");
  const evidence = [...input.evidence].sort((a, b) =>
    a.candidateIdentity.localeCompare(b.candidateIdentity)
  );
  const evidenceIdentities = evidence.map((row) => row.candidateIdentity);
  if (
    evidenceIdentities.length !== input.roll.candidates.length ||
    evidenceIdentities.some((identity, i) => identity !== input.roll.candidates[i]) ||
    evidence.some((row) => row.partyId !== input.roll.canonicalPartyId)
  )
    throw new Error("Nomination certification requires exact frozen qualified nominees");
  if (
    new Set(input.ballots.map((row) => row.identity)).size !== input.ballots.length ||
    input.ballots.some(
      (row) =>
        !RECEIPT.test(row.receiptId) ||
        row.contestReceiptId !== input.contestReceiptId ||
        !input.roll.voters.some((voter) => voter.identity === row.identity) ||
        !row.preferences.length ||
        new Set(row.preferences).size !== row.preferences.length ||
        row.preferences.some((identity) => !input.roll.candidates.includes(identity))
    )
  )
    throw new Error("Nomination ballots disagree with the frozen contest");
  const count = countTerenaNomination(
    evidence,
    input.roll.voters,
    input.ballots.map((row) => ({ identity: row.identity, preferences: row.preferences }))
  );
  const nomineeIdentity = count.elected[0];
  if (!nomineeIdentity || count.elected.length !== 1)
    throw new Error("Nomination count has no unique nominee");
  const nomineeCandidateId = input.nominees[nomineeIdentity];
  if (!RECEIPT.test(nomineeCandidateId ?? ""))
    throw new Error("Nominee has no native candidate record");
  return {
    receiptId: input.receiptId,
    contestReceiptId: input.contestReceiptId,
    rollReceiptId: input.roll.receiptId,
    nomineeIdentity,
    nomineeCandidateId,
    certifiedTurn: input.turn,
    certifiedAt: input.at,
    count: { ...count, elected: [nomineeIdentity] },
  };
}
