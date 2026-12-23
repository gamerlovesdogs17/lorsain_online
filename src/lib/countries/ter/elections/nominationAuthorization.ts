import { type Db, type ObjectId } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateAtTurn,
} from "../rules/presidentialElection";
import {
  buildTerenaNominationAuthorization,
  buildTerenaNominationDelegateRoll,
  terenaNominationAuthorizationCovers,
  terenaNominationDelegateRollNeedsReplacement,
} from "../rules/nominationAuthorization";
import canonicalParties from "../data/terena_parties.json";
import geography from "../data/terena_geography.json";
import { partyChairAuthority } from "@/lib/parties/rules/chairAuthority";

export async function loadTerenaNominationAuthorization(
  db: Db,
  scope: { electionId: ObjectId; nativePartyId: ObjectId; canonicalPartyId: string }
) {
  const row = await electionsCollection(db).findOne(
    {
      _id: scope.electionId,
      countryId: "TER",
      electionType: { $in: ["president", "special_president"] },
    },
    { projection: { terenaNominationAuthorizations: 1 } }
  );
  const authorization = row?.terenaNominationAuthorizations?.[scope.nativePartyId.toHexString()];
  return terenaNominationAuthorizationCovers(authorization, {
    ...scope,
    electionId: scope.electionId.toHexString(),
    nativePartyId: scope.nativePartyId.toHexString(),
  })
    ? authorization
    : undefined;
}

export interface TerenaNominationCommand {
  electionId: ObjectId;
  partyId: ObjectId;
  receiptId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
}

/** The caller supplies an authenticated actor or an explicitly exercised native NPC decision. */
export interface TerenaNominationCommandOptions {
  turn?: number;
  allowProcessing?: boolean;
}

export async function authorizeTerenaNominationContest(
  db: Db,
  input: TerenaNominationCommand,
  now: Date,
  options?: TerenaNominationCommandOptions
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime()))
    throw new Error("Invalid nomination authorization timestamp");
  return withSessionDb(db, async (tx) => {
    const { party, election, authorization } = await loadTerenaNominationChairContext(
      tx,
      input,
      now,
      options
    );
    const key = input.partyId.toHexString();
    const existing = election.terenaNominationAuthorizations?.[key];
    if (existing) {
      if (
        existing.receiptId !== authorization.receiptId ||
        existing.authorizedBy !== authorization.authorizedBy ||
        !terenaNominationAuthorizationCovers(existing, authorization)
      )
        throw new Error("The native party contest already has a different authorization");
      return { applied: false, authorization: existing };
    }
    const chairFilter =
      input.actor.kind === "npp"
        ? { chairId: null, chairNppId: input.actor.id }
        : party.chairId
          ? { chairId: input.actor.id }
          : { chairId: null, chairNppId: null, viceChairId: input.actor.id };
    const locked = await politicalPartiesCollection(tx).updateOne(
      { _id: party._id, countryId: "TER", ...chairFilter },
      { $inc: { nominationAuthorizationRevision: 1 }, $set: { updatedAt: now } }
    );
    if (locked.matchedCount !== 1) throw new Error("Native party chair authority changed");
    const saved = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        status: election.status,
        [`terenaNominationAuthorizations.${key}`]: { $exists: false },
      },
      { $set: { [`terenaNominationAuthorizations.${key}`]: authorization, updatedAt: now } }
    );
    if (saved.matchedCount !== 1)
      throw new Error("Native nomination authorization custody changed");
    return { applied: true, authorization };
  });
}

export async function appointTerenaNominationDelegates(
  db: Db,
  input: TerenaNominationCommand & { delegates: { kind: "npp" | "player"; id: ObjectId }[] },
  now: Date,
  options?: TerenaNominationCommandOptions
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid delegate appointment timestamp");
  return withSessionDb(db, async (tx) => {
    const {
      party,
      election,
      authorization: chairDecision,
    } = await loadTerenaNominationChairContext(tx, input, now, options);
    const key = party._id.toHexString();
    const contest = election.terenaNominationAuthorizations?.[key];
    if (!contest || !terenaNominationAuthorizationCovers(contest, chairDecision))
      throw new Error("Delegate appointment requires an explicitly authorized native contest");
    const [npps, players, organizations, memberNpps, memberPlayers] = await Promise.all([
      nppsCollection(tx)
        .find(
          {
            _id: { $in: input.delegates.filter((row) => row.kind === "npp").map((row) => row.id) },
            countryId: "TER",
            party: String(party.sequentialId),
            retiredAt: null,
          },
          { projection: { homeState: 1, terenaBackground: 1 } }
        )
        .toArray(),
      charactersCollection(tx)
        .find(
          {
            _id: {
              $in: input.delegates.filter((row) => row.kind === "player").map((row) => row.id),
            },
            countryId: "TER",
            party: String(party.sequentialId),
          },
          { projection: { homeState: 1 } }
        )
        .toArray(),
      contest.canonicalPartyId === "PARTY_RL"
        ? statePartyOrgCollection(tx)
            .find(
              { countryId: "TER", partyId: String(party.sequentialId) },
              { projection: { stateId: 1 } }
            )
            .toArray()
        : Promise.resolve([]),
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
    const roll = buildTerenaNominationDelegateRoll({
      contest,
      chairDecision,
      identities: input.delegates.map((row) => `${row.kind}:${row.id}`),
      members: [
        ...npps.map((person) => ({
          identity: `npp:${person._id}`,
          provinceId: person.homeState,
          canonicalUnionBackground: person.terenaBackground === "unions",
        })),
        ...players.map((person) => ({
          identity: `player:${person._id}`,
          provinceId: person.homeState,
          canonicalUnionBackground: false,
        })),
      ],
      provinces: geography.provinces.map((row) => row.id),
      organizedProvinces: organizations.map((row) => row.stateId),
    });
    const existing = contest.delegateRoll;
    if (existing) {
      const current = terenaNominationDelegateRollNeedsReplacement({
        roll: existing,
        activeMemberIdentities: [
          ...memberNpps.map((row) => `npp:${row._id}`),
          ...memberPlayers.map((row) => `player:${row._id}`),
        ],
        unionBackgroundIdentities: memberNpps
          .filter((row) => row.terenaBackground === "unions")
          .map((row) => `npp:${row._id}`),
      });
      if (!current.needsReplacement) {
        if (
          existing.receiptId !== roll.receiptId ||
          existing.authorizedBy !== roll.authorizedBy ||
          JSON.stringify(existing.delegates) !== JSON.stringify(roll.delegates)
        )
          throw new Error("The native contest already has a different delegate appointment");
        return { applied: false, delegateRoll: existing };
      }
      if (
        contest.frozenRoll ||
        contest.certification ||
        Object.keys(contest.ballots ?? {}).length > 0
      )
        throw new Error("A frozen native contest cannot replace its delegate appointment");
    }
    const chairFilter =
      input.actor.kind === "npp"
        ? { chairId: null, chairNppId: input.actor.id }
        : party.chairId
          ? { chairId: input.actor.id }
          : { chairId: null, chairNppId: null, viceChairId: input.actor.id };
    const locked = await politicalPartiesCollection(tx).updateOne(
      { _id: party._id, countryId: "TER", ...chairFilter },
      { $inc: { nominationAuthorizationRevision: 1 }, $set: { updatedAt: now } }
    );
    if (locked.matchedCount !== 1) throw new Error("Native party chair authority changed");
    const saved = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        status: election.status,
        [`terenaNominationAuthorizations.${key}.receiptId`]: contest.receiptId,
        ...(existing
          ? {
              [`terenaNominationAuthorizations.${key}.delegateRoll.receiptId`]: existing.receiptId,
              [`terenaNominationAuthorizations.${key}.frozenRoll`]: { $exists: false },
            }
          : { [`terenaNominationAuthorizations.${key}.delegateRoll`]: { $exists: false } }),
      },
      {
        $set: { [`terenaNominationAuthorizations.${key}.delegateRoll`]: roll, updatedAt: now },
        ...(existing
          ? {
              $push: {
                [`terenaNominationAuthorizations.${key}.delegateRollHistory`]: existing,
              },
            }
          : {}),
      }
    );
    if (saved.matchedCount !== 1) throw new Error("Native delegate appointment custody changed");
    return { applied: true, delegateRoll: roll, replaced: Boolean(existing) };
  });
}

async function loadTerenaNominationChairContext(
  tx: Db,
  input: TerenaNominationCommand,
  now: Date,
  options?: TerenaNominationCommandOptions
) {
  const [party, election, state, person] = await Promise.all([
    politicalPartiesCollection(tx).findOne({ _id: input.partyId, countryId: "TER" }),
    electionsCollection(tx).findOne({
      _id: input.electionId,
      countryId: "TER",
      electionType: { $in: ["president", "special_president"] },
      status: { $in: ["upcoming", "active"] },
    }),
    gameStateCollection(tx).findOne({ _id: "current" }),
    input.actor.kind === "npp"
      ? nppsCollection(tx).findOne(
          { _id: input.actor.id, countryId: "TER", retiredAt: null },
          { projection: { party: 1 } }
        )
      : charactersCollection(tx).findOne(
          { _id: input.actor.id, countryId: "TER" },
          { projection: { party: 1 } }
        ),
  ]);
  if (!party || !election || state?.preset !== "2028-default" || state.startingYear !== 2028)
    throw new Error("Nomination authorization requires an existing isolated native contest");
  assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
  if (
    election.state !== "TER" ||
    election.totalSeats !== 1 ||
    election.conversionTerms ||
    election.terenaPresidentialMandate.certification
  )
    throw new Error("A certified contest cannot acquire new nomination authority");
  const canonical = canonicalParties.parties.find((row) => row.name === party.name);
  if (!canonical) throw new Error("Nomination authority requires a canonical native party");
  const chair = partyChairAuthority({
    chairId: party.chairId?.toHexString() ?? null,
    chairNppId: party.chairNppId?.toHexString(),
    viceChairId: party.viceChairId?.toHexString() ?? null,
  });
  const chairIdentity = chair ? `${chair.kind}:${chair.id}` : null;
  const turn = options?.turn ?? state.currentTurn;
  const authorization = buildTerenaNominationAuthorization({
    receiptId: input.receiptId.toHexString(),
    electionId: input.electionId.toHexString(),
    nativePartyId: input.partyId.toHexString(),
    canonicalPartyId: canonical.id,
    actorIdentity: `${input.actor.kind}:${input.actor.id}`,
    chairIdentity,
    activeMember: person?.party === String(party.sequentialId),
    turn,
    civilDate: terenaCivilDateAtTurn(turn, state.startingYear, {
      preIterationActive: state.preIteration?.active,
      preIterationTurns: state.preIterationTurns,
    }),
    pollDate: election.terenaPresidentialMandate.pollDate,
    at: now.toISOString(),
  });
  return { party, election, authorization };
}
