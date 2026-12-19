import pack from "../data/terena_nomination_rules.json";
import { countRationalIrv, rankedBallotWeight } from "@/lib/elections/rules/prStv";

export const TERENA_DEVELOPMENT_NOMINATION_POLICY = "TER-DEV-NOMINATION-1";

export function terenaNominationFilingWindow(input: {
  status: string;
  currentTurn: number;
  primaryEndTurn?: number;
  pollTurn: number;
  processing: boolean;
}) {
  return (
    ["upcoming", "active"].includes(input.status) &&
    !input.processing &&
    Number.isFinite(input.pollTurn) &&
    Number.isSafeInteger(input.currentTurn) &&
    input.currentTurn >= 1 &&
    Number.isSafeInteger(input.primaryEndTurn) &&
    input.primaryEndTurn! > input.currentTurn &&
    input.primaryEndTurn! <= input.pollTurn
  );
}

function displayCollegeShare(weight: { numerator: string; denominator: string }) {
  const precision = BigInt(10) ** BigInt(18);
  return (
    Number((BigInt(weight.numerator) * precision) / BigInt(weight.denominator)) / Number(precision)
  );
}

export function terenaNominationRule(partyId: string) {
  const rule = pack.rules.find((row) => row.party_id === partyId);
  if (!rule) throw new Error("Unknown canonical nomination rule");
  return rule;
}

export interface TerenaNominationEvidence {
  partyId: string;
  candidateIdentity: string;
  legallyEligible: boolean;
  authority: { partyId: string; receiptId: string; policy: string } | null;
  memberNominations: readonly { identity: string; partyId: string; activeMember: boolean }[];
  caucusSize: number;
  caucusEndorsements: readonly {
    identity: string;
    partyId: string;
    activeAssemblyMember: boolean;
  }[];
  registeredSupporter: boolean;
  provincialEndorsements: readonly {
    organizationId: string;
    provinceId: string;
    partyId: string;
  }[];
  provinceIds: readonly string[];
}

/** Authorization and roll facts must be loaded by the native host, never accepted from a request body. */
export function terenaNominationGaps(input: TerenaNominationEvidence) {
  const rule = terenaNominationRule(input.partyId);
  if (!input.candidateIdentity) throw new Error("Nomination requires a native identity");
  const gaps: string[] = [];
  if (!input.legallyEligible) gaps.push("Native public-law eligibility is required");
  if (rule.method === "none") return gaps;
  if (
    !input.authority?.receiptId ||
    input.authority.partyId !== input.partyId ||
    input.authority.policy !== TERENA_DEVELOPMENT_NOMINATION_POLICY
  )
    gaps.push("Actual native party bylaw authorization is required");
  if (input.partyId === "PARTY_LAB" || input.partyId === "PARTY_GRN") {
    const nominations = new Set(
      input.memberNominations
        .filter(
          (row) =>
            row.activeMember &&
            row.partyId === input.partyId &&
            row.identity !== input.candidateIdentity
        )
        .map((row) => row.identity)
    );
    if (!nominations.size)
      gaps.push("An additional active party member must nominate the candidate");
  }
  if (input.partyId === "PARTY_NU") {
    if (!Number.isSafeInteger(input.caucusSize) || input.caucusSize < 1)
      gaps.push("The actual eligible Assembly caucus is required");
    else {
      const endorsements = new Set(
        input.caucusEndorsements
          .filter((row) => row.partyId === input.partyId && row.activeAssemblyMember)
          .map((row) => row.identity)
      );
      if (endorsements.size > input.caucusSize)
        throw new Error("Endorsements exceed the native caucus");
      if (
        endorsements.size <
        Math.ceil(
          input.caucusSize *
            pack.rules.find((row) => row.party_id === "PARTY_NU")!.entry_requirements
              .assembly_caucus_endorsement_fraction!
        )
      )
        gaps.push("The canonical fifteen-percent caucus endorsement threshold is unmet");
    }
  }
  if (input.partyId === "PARTY_CR" && !input.registeredSupporter)
    gaps.push("Actual native supporter registration is required");
  if (input.partyId === "PARTY_PM" || input.partyId === "PARTY_RL") {
    const provinces = new Set(input.provinceIds);
    const organizations = new Map<string, string>();
    for (const row of input.provincialEndorsements) {
      if (row.partyId !== input.partyId || !provinces.has(row.provinceId) || !row.organizationId)
        continue;
      const prior = organizations.get(row.organizationId);
      if (prior && prior !== row.provinceId)
        throw new Error("A native organization cannot represent two provinces");
      organizations.set(row.organizationId, row.provinceId);
    }
    if (
      input.partyId === "PARTY_PM" &&
      new Set(organizations.values()).size <
        pack.rules.find((row) => row.party_id === "PARTY_PM")!.entry_requirements
          .provincial_organization_endorsements_min!
    )
      gaps.push("Four distinct native provincial organizations must endorse");
    if (input.partyId === "PARTY_RL" && !organizations.size)
      gaps.push("Actual native provincial nomination support is required");
  }
  return gaps;
}

/** The approved provincial floor remains reserved even when a province casts no delegate ballot. */
export function terenaRegionalDelegateWeights(
  rows: readonly { provinceId: string; members: number; voteStrength: number }[]
) {
  if (
    rows.length !== 21 ||
    new Set(rows.map((row) => row.provinceId)).size !== 21 ||
    rows.some(
      (row) =>
        !row.provinceId ||
        ![row.members, row.voteStrength].every((value) => Number.isFinite(value) && value >= 0)
    )
  )
    throw new Error("Regional delegate weights require all twenty-one native provinces");
  const members = rows.reduce((sum, row) => sum + row.members, 0);
  const votes = rows.reduce((sum, row) => sum + row.voteStrength, 0);
  if (![members, votes].every((value) => Number.isFinite(value) && value > 0))
    throw new Error("Regional delegate weights require actual membership and vote denominators");
  if (!Number.isSafeInteger(members) || rows.some((row) => !Number.isSafeInteger(row.members)))
    throw new Error("Regional membership requires actual integer people");
  const voteParts = rows.map((row) => {
    const [coefficient, exponent = "0"] = String(row.voteStrength).toLowerCase().split("e");
    const [whole, decimal = ""] = coefficient.split(".");
    return { units: BigInt(whole + decimal), places: decimal.length - Number(exponent) };
  });
  const places = Math.max(0, ...voteParts.map((part) => part.places));
  const voteUnits = voteParts.map(
    (part) => part.units * BigInt(10) ** BigInt(places - part.places)
  );
  const totalVotes = voteUnits.reduce((sum, value) => sum + value, BigInt(0));
  const totalMembers = BigInt(members);
  return rows.map((row, i) => {
    const exactWeight = rankedBallotWeight(
      BigInt(2) * totalMembers * totalVotes +
        BigInt(79) * (BigInt(row.members) * totalVotes + voteUnits[i] * totalMembers),
      BigInt(200) * totalMembers * totalVotes
    );
    return {
      provinceId: row.provinceId,
      exactWeight,
      weight: displayCollegeShare(exactWeight),
    };
  });
}

export function terenaLabourVotingRoll(
  memberIdentities: readonly string[],
  unionDelegateIdentities: readonly string[]
) {
  const members = new Set(memberIdentities),
    delegates = new Set(unionDelegateIdentities);
  if (
    !members.size ||
    !delegates.size ||
    members.size !== memberIdentities.length ||
    delegates.size !== unionDelegateIdentities.length ||
    [...members].some((id) => !id) ||
    [...delegates].some((id) => !members.has(id))
  )
    throw new Error("Labour requires distinct authorized member and affiliated-union rolls");
  return [...members].map((identity) => {
    const exactWeight = rankedBallotWeight(
      BigInt(4 * delegates.size + (delegates.has(identity) ? members.size : 0)),
      BigInt(5) * BigInt(members.size) * BigInt(delegates.size)
    );
    return {
      identity,
      memberWeight: 0.8 / members.size,
      unionWeight: delegates.has(identity) ? 0.2 / delegates.size : 0,
      weight: displayCollegeShare(exactWeight),
      exactWeight,
    };
  });
}

export function terenaRegionalVotingRoll(
  provinces: Parameters<typeof terenaRegionalDelegateWeights>[0],
  delegates: readonly { identity: string; provinceId: string }[]
) {
  const weights = terenaRegionalDelegateWeights(provinces);
  if (
    new Set(delegates.map((row) => row.identity)).size !== delegates.length ||
    delegates.some(
      (row) => !row.identity || !weights.some((province) => province.provinceId === row.provinceId)
    )
  )
    throw new Error(
      "Provincial delegate identities must be distinct and belong to a native province"
    );
  const roll = weights.flatMap((province) => {
    const voters = delegates.filter((row) => row.provinceId === province.provinceId);
    return voters.map((row) => ({
      ...row,
      exactWeight: rankedBallotWeight(
        BigInt(province.exactWeight.numerator),
        BigInt(province.exactWeight.denominator) * BigInt(voters.length)
      ),
    }));
  });
  return {
    roll,
    unrepresentedProvinces: weights.filter(
      (province) => !delegates.some((row) => row.provinceId === province.provinceId)
    ),
  };
}

/** The host supplies authorized rolls and actual submissions; abstentions retain no invented ranking. */
export function countTerenaNomination(
  candidates: readonly TerenaNominationEvidence[],
  roll: readonly { identity: string; exactWeight: { numerator: string; denominator: string } }[],
  submissions: readonly { identity: string; preferences: string[] }[]
) {
  if (
    !candidates.length ||
    new Set(candidates.map((row) => row.partyId)).size !== 1 ||
    candidates.some((row) => terenaNominationGaps(row).length)
  )
    throw new Error("Nomination count requires qualified candidates from one authorized party");
  const eligible = new Map(roll.map((row) => [row.identity, row]));
  if (!eligible.size || eligible.size !== roll.length || roll.some((row) => !row.identity))
    throw new Error("Nomination requires a finite distinct authorized voter roll");
  if (
    roll.some(
      (row) =>
        !/^[1-9]\d*$/.test(row.exactWeight.numerator) ||
        !/^[1-9]\d*$/.test(row.exactWeight.denominator)
    )
  )
    throw new Error("Every eligible voter requires a positive exact college weight");
  if (
    new Set(submissions.map((row) => row.identity)).size !== submissions.length ||
    submissions.some((row) => !eligible.has(row.identity))
  )
    throw new Error("Nomination ballot is duplicated or outside the authorized roll");
  const result = countRationalIrv(
    candidates.map((row) => row.candidateIdentity),
    submissions.map((row) => ({
      preferences: row.preferences,
      weight: eligible.get(row.identity)!.exactWeight,
    }))
  );
  return { ...result, eligibleVoters: roll.length, abstentions: roll.length - submissions.length };
}
