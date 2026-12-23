import type { Db, ObjectId } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateTurn,
} from "../rules/presidentialElection";
import { loadTerenaNominationAuthorization } from "./nominationAuthorization";
import { terenaNominationDelegateRollNeedsReplacement } from "../rules/nominationAuthorization";
import { inspectTerenaNominationApplicationInTransaction } from "./nominationApplication";
import {
  assertTerenaNominationFrozenRoll,
  buildTerenaNominationBallot,
  buildTerenaNominationFrozenRoll,
  certifyTerenaNomination as buildNominationCertification,
  terenaNominationRollKind,
  type TerenaNominationCertification,
} from "../rules/nominationRolls";
import canonicalParties from "../data/terena_parties.json";
import geography from "../data/terena_geography.json";

async function loadNominationRollContext(
  tx: Db,
  input: {
    electionId: ObjectId;
    partyId: ObjectId;
    now: Date;
    options?: { turn?: number; allowProcessing?: boolean };
  }
) {
  const [election, party, state] = await Promise.all([
    electionsCollection(tx).findOne({
      _id: input.electionId,
      countryId: "TER",
      electionType: { $in: ["president", "special_president"] },
      status: { $in: ["upcoming", "active"] },
    }),
    politicalPartiesCollection(tx).findOne({
      _id: input.partyId,
      countryId: "TER",
      regimeStatus: { $ne: "banned" },
    }),
    gameStateCollection(tx).findOne({ _id: "current" }),
  ]);
  if (!election || !party || state?.preset !== "2028-default" || state.startingYear !== 2028)
    throw new Error("Nomination roll requires an existing isolated native contest");
  const primaryEndTurn = election.primaryEndTurn;
  if (
    election.state !== "TER" ||
    election.totalSeats !== 1 ||
    election.conversionTerms ||
    !Number.isSafeInteger(primaryEndTurn)
  )
    throw new Error("Nomination roll requires exact native presidential scope");
  assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
  if (election.terenaPresidentialMandate.certification)
    throw new Error("A certified contest cannot change its nomination roll");
  if (state.isProcessing === true && !input.options?.allowProcessing)
    throw new Error("Nomination roll custody is unavailable while the turn is processing");
  const currentTurn = input.options?.turn ?? state.currentTurn;
  const canonical = canonicalParties.parties.find((row) => row.name === party.name);
  if (!canonical) throw new Error("Nomination roll requires a canonical native party");
  const pollTurn = terenaCivilDateTurn(
    election.terenaPresidentialMandate.pollDate,
    state.startingYear
  );
  if (currentTurn < primaryEndTurn! || currentTurn >= pollTurn)
    throw new Error("Nomination roll requires the closed filing window before polling day");
  return {
    election,
    party,
    state,
    canonical,
    pollTurn,
    primaryEndTurn: primaryEndTurn!,
    currentTurn,
  };
}

/** Freezing reads current native entry evidence and writes one immutable contest roll. */
export async function freezeTerenaNominationRoll(input: {
  db: Db;
  electionId: ObjectId;
  partyId: ObjectId;
  receiptId: ObjectId;
  now: Date;
  options?: { turn?: number; allowProcessing?: boolean };
}) {
  assertTerenaConstitutionalTarget(input.db);
  if (!Number.isFinite(input.now.getTime()))
    throw new Error("Invalid nomination roll freeze timestamp");
  return withSessionDb(input.db, async (tx) => {
    const { election, party, canonical, primaryEndTurn, currentTurn } =
      await loadNominationRollContext(tx, input);
    const authorization = await loadTerenaNominationAuthorization(tx, {
      electionId: election._id,
      nativePartyId: party._id,
      canonicalPartyId: canonical.id,
    });
    if (!authorization)
      throw new Error("Frozen roll requires an explicitly authorized native contest");
    const kind = terenaNominationRollKind(canonical.id);
    const expectedDelegateKind = (
      { member_union: "union", convention: "convention", provincial: "provincial" } as const
    )[kind as "member_union" | "convention" | "provincial"];
    if (
      expectedDelegateKind &&
      (!authorization.delegateRoll || authorization.delegateRoll.kind !== expectedDelegateKind)
    )
      throw new Error(
        "The native contest requires an authorized delegate appointment before its roll can freeze"
      );
    const candidates = await electionCandidatesCollection(tx)
      .find({ electionId: election._id, countryId: "TER", status: "active" })
      .toArray();
    const applications = candidates.filter(
      (candidate) =>
        candidate.terenaNomination?.canonicalPartyId === canonical.id &&
        candidate.terenaNomination.authorityReceiptId === authorization.receiptId
    );
    const qualified: {
      candidate: (typeof candidates)[number];
      inspection: Awaited<ReturnType<typeof inspectTerenaNominationApplicationInTransaction>>;
    }[] = [];
    for (const candidate of applications) {
      const inspection = await inspectTerenaNominationApplicationInTransaction(
        tx,
        candidate._id,
        currentTurn
      );
      if (inspection.entryEligible) qualified.push({ candidate, inspection });
    }
    if (!qualified.length) throw new Error("Frozen roll requires at least one qualified nominee");
    const [memberNpps, memberPlayers] = await Promise.all([
      nppsCollection(tx)
        .find(
          { countryId: "TER", party: String(party.sequentialId), retiredAt: null },
          { projection: { _id: 1, homeState: 1, terenaBackground: 1 } }
        )
        .toArray(),
      charactersCollection(tx)
        .find(
          { countryId: "TER", party: String(party.sequentialId) },
          { projection: { _id: 1, homeState: 1 } }
        )
        .toArray(),
    ]);
    const members = [
      ...memberNpps.map((row) => ({
        identity: `npp:${row._id}`,
        provinceId: row.homeState ?? "",
      })),
      ...memberPlayers.map((row) => ({
        identity: `player:${row._id}`,
        provinceId: row.homeState ?? "",
      })),
    ];
    const delegates = authorization.delegateRoll?.delegates ?? [];
    if (expectedDelegateKind) {
      const memberIdentities = members.map((row) => row.identity);
      const current = terenaNominationDelegateRollNeedsReplacement({
        roll: authorization.delegateRoll,
        activeMemberIdentities: memberIdentities,
        unionBackgroundIdentities: memberNpps
          .filter((row) => row.terenaBackground === "unions")
          .map((row) => `npp:${row._id}`),
      });
      if (current.needsReplacement)
        throw new Error(
          "Nomination delegates are no longer current party members; appoint replacements before freezing the roll"
        );
    }
    let provinces: { provinceId: string; voteStrength: number }[] = [];
    if (kind === "provincial") {
      const organizations = await statePartyOrgCollection(tx)
        .find(
          { countryId: "TER", partyId: String(party.sequentialId) },
          { projection: { stateId: 1, registration: 1 } }
        )
        .toArray();
      const byProvince = new Map(organizations.map((row) => [row.stateId, row.registration]));
      provinces = geography.provinces.map((province) => ({
        provinceId: province.id,
        voteStrength: byProvince.get(province.id) ?? Number.NaN,
      }));
      if (provinces.some((row) => !Number.isFinite(row.voteStrength)))
        throw new Error(
          "Provincial roll requires canonical native vote strength for every province"
        );
    }
    const supporters = [...new Set(qualified.flatMap((row) => row.inspection.qualifiedSupporters))];
    if (kind === "supporter" && !supporters.length)
      throw new Error("Civic supporter roll requires at least one actual native registration");
    const roll = buildTerenaNominationFrozenRoll({
      receiptId: input.receiptId.toHexString(),
      contestReceiptId: authorization.receiptId,
      canonicalPartyId: canonical.id,
      candidates: qualified.map((row) => row.inspection.candidateIdentity),
      members,
      delegates,
      supporters,
      provinces,
      provinceIds: geography.provinces.map((province) => province.id),
      turn: currentTurn,
      at: input.now.toISOString(),
    });
    const key = party._id.toHexString();
    const existing = authorization.frozenRoll;
    if (existing) {
      if (JSON.stringify(existing) === JSON.stringify(roll))
        return { applied: false, frozenRoll: existing };
      throw new Error("The native contest already has a different frozen roll");
    }
    const partyFence = await politicalPartiesCollection(tx).updateOne(
      { _id: party._id, countryId: "TER", regimeStatus: { $ne: "banned" } },
      { $inc: { nominationAuthorizationRevision: 1 }, $set: { updatedAt: input.now } }
    );
    if (partyFence.matchedCount !== 1) throw new Error("Nomination roll party custody changed");
    const saved = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        status: election.status,
        primaryEndTurn,
        [`terenaNominationAuthorizations.${key}.receiptId`]: authorization.receiptId,
        [`terenaNominationAuthorizations.${key}.frozenRoll`]: { $exists: false },
      },
      {
        $set: {
          [`terenaNominationAuthorizations.${key}.frozenRoll`]: roll,
          updatedAt: input.now,
        },
        $inc: { primarySnapshotRevision: 1 },
      }
    );
    if (saved.matchedCount !== 1) throw new Error("Nomination roll contest custody changed");
    return { applied: true, frozenRoll: roll };
  });
}

/** A voter must be a current native person inside the frozen roll. */
export async function castTerenaNominationBallot(input: {
  db: Db;
  electionId: ObjectId;
  partyId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
  receiptId: ObjectId;
  preferences: readonly string[];
  now: Date;
  options?: { turn?: number; allowProcessing?: boolean };
}) {
  assertTerenaConstitutionalTarget(input.db);
  if (!Number.isFinite(input.now.getTime())) throw new Error("Invalid nomination ballot timestamp");
  return withSessionDb(input.db, async (tx) => {
    const { election, party, canonical, primaryEndTurn, currentTurn } =
      await loadNominationRollContext(tx, input);
    const authorization = await loadTerenaNominationAuthorization(tx, {
      electionId: election._id,
      nativePartyId: party._id,
      canonicalPartyId: canonical.id,
    });
    if (!authorization?.frozenRoll)
      throw new Error("Nomination ballot requires a frozen native contest roll");
    const roll = authorization.frozenRoll;
    assertTerenaNominationFrozenRoll(roll);
    const person =
      input.actor.kind === "npp"
        ? await nppsCollection(tx).findOne(
            { _id: input.actor.id, countryId: "TER", retiredAt: null },
            { projection: { _id: 1 } }
          )
        : await charactersCollection(tx).findOne(
            { _id: input.actor.id, countryId: "TER" },
            { projection: { _id: 1 } }
          );
    if (!person) throw new Error("Nomination ballot requires a current native voter");
    const identity = `${input.actor.kind}:${input.actor.id.toHexString()}`;
    const ballot = buildTerenaNominationBallot({
      receiptId: input.receiptId.toHexString(),
      contestReceiptId: authorization.receiptId,
      roll,
      identity,
      preferences: input.preferences,
      turn: currentTurn,
      at: input.now.toISOString(),
    });
    const key = party._id.toHexString();
    const existing = authorization.ballots?.[identity];
    if (existing) {
      if (
        existing.receiptId === ballot.receiptId &&
        existing.contestReceiptId === ballot.contestReceiptId &&
        existing.identity === ballot.identity &&
        JSON.stringify(existing.preferences) === JSON.stringify(ballot.preferences)
      )
        return { applied: false, ballot: existing };
      throw new Error("This native voter already has a different nomination ballot");
    }
    const partyFence = await politicalPartiesCollection(tx).updateOne(
      { _id: party._id, countryId: "TER", regimeStatus: { $ne: "banned" } },
      { $inc: { nominationAuthorizationRevision: 1 }, $set: { updatedAt: input.now } }
    );
    if (partyFence.matchedCount !== 1) throw new Error("Nomination ballot party custody changed");
    const voterFence =
      input.actor.kind === "npp"
        ? await nppsCollection(tx).updateOne(
            { _id: input.actor.id, countryId: "TER", retiredAt: null },
            { $inc: { nominationSupportRevision: 1 } }
          )
        : await charactersCollection(tx).updateOne(
            { _id: input.actor.id, countryId: "TER" },
            { $inc: { nominationSupportRevision: 1 } }
          );
    if (voterFence.matchedCount !== 1) throw new Error("Nomination ballot voter custody changed");
    const saved = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        status: election.status,
        primaryEndTurn,
        [`terenaNominationAuthorizations.${key}.receiptId`]: authorization.receiptId,
        [`terenaNominationAuthorizations.${key}.frozenRoll.receiptId`]: roll.receiptId,
        [`terenaNominationAuthorizations.${key}.ballots.${identity}`]: { $exists: false },
      },
      {
        $set: {
          [`terenaNominationAuthorizations.${key}.ballots.${identity}`]: ballot,
          updatedAt: input.now,
        },
        $inc: { primarySnapshotRevision: 1 },
      }
    );
    if (saved.matchedCount !== 1) throw new Error("Nomination ballot contest custody changed");
    return { applied: true, ballot };
  });
}

/** Certification freezes the native nomination count and its unique nominee. */
export async function certifyTerenaNomination(input: {
  db: Db;
  electionId: ObjectId;
  partyId: ObjectId;
  receiptId: ObjectId;
  now: Date;
  options?: { turn?: number; allowProcessing?: boolean };
}) {
  assertTerenaConstitutionalTarget(input.db);
  if (!Number.isFinite(input.now.getTime()))
    throw new Error("Invalid nomination certification timestamp");
  return withSessionDb(input.db, async (tx) => {
    const { election, party, canonical, primaryEndTurn, currentTurn } =
      await loadNominationRollContext(tx, input);
    const authorization = await loadTerenaNominationAuthorization(tx, {
      electionId: election._id,
      nativePartyId: party._id,
      canonicalPartyId: canonical.id,
    });
    if (!authorization?.frozenRoll)
      throw new Error("Nomination certification requires a frozen native contest roll");
    const roll = authorization.frozenRoll;
    assertTerenaNominationFrozenRoll(roll);
    const candidates = await electionCandidatesCollection(tx)
      .find({ electionId: election._id, countryId: "TER", status: "active" })
      .toArray();
    const applications = candidates.filter(
      (candidate) =>
        candidate.terenaNomination?.canonicalPartyId === canonical.id &&
        candidate.terenaNomination.authorityReceiptId === authorization.receiptId
    );
    const byIdentity = new Map(
      applications.map((candidate) => [
        `${candidate.isNPP ? "npp" : "player"}:${candidate.isNPP ? candidate.nppId : candidate.characterId}`,
        candidate,
      ])
    );
    const evidence = [];
    const nominees: Record<string, string> = {};
    for (const identity of roll.candidates) {
      const candidate = byIdentity.get(identity);
      if (!candidate) throw new Error("Frozen nominee no longer has an active native application");
      const inspection = await inspectTerenaNominationApplicationInTransaction(
        tx,
        candidate._id,
        currentTurn
      );
      if (!inspection.entryEligible)
        throw new Error(`Frozen nominee no longer qualifies: ${inspection.gaps.join("; ")}`);
      evidence.push(inspection.evidence);
      nominees[identity] = candidate._id.toHexString();
    }
    const ballots = Object.values(authorization.ballots ?? {});
    if (!ballots.length) throw new Error("Nomination certification requires actual ballots");
    const certification: TerenaNominationCertification = buildNominationCertification({
      receiptId: input.receiptId.toHexString(),
      contestReceiptId: authorization.receiptId,
      roll,
      evidence,
      ballots,
      nominees,
      turn: currentTurn,
      at: input.now.toISOString(),
    });
    const key = party._id.toHexString();
    const existing = authorization.certification;
    if (existing) {
      if (JSON.stringify(existing) === JSON.stringify(certification))
        return { applied: false, certification: existing };
      throw new Error("The native contest already has a different certification");
    }
    const partyFence = await politicalPartiesCollection(tx).updateOne(
      { _id: party._id, countryId: "TER", regimeStatus: { $ne: "banned" } },
      { $inc: { nominationAuthorizationRevision: 1 }, $set: { updatedAt: input.now } }
    );
    if (partyFence.matchedCount !== 1)
      throw new Error("Nomination certification party custody changed");
    const saved = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        status: election.status,
        primaryEndTurn,
        [`terenaNominationAuthorizations.${key}.receiptId`]: authorization.receiptId,
        [`terenaNominationAuthorizations.${key}.frozenRoll.receiptId`]: roll.receiptId,
        [`terenaNominationAuthorizations.${key}.certification`]: { $exists: false },
      },
      {
        $set: {
          [`terenaNominationAuthorizations.${key}.certification`]: certification,
          updatedAt: input.now,
        },
        $inc: { primarySnapshotRevision: 1 },
      }
    );
    if (saved.matchedCount !== 1)
      throw new Error("Nomination certification contest custody changed");
    return { applied: true, certification };
  });
}
