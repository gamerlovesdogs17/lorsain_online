import { type Db, type ObjectId } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateAtTurn,
} from "../rules/presidentialElection";
import {
  buildTerenaNominationAuthorization,
  terenaNominationAuthorizationCovers,
} from "../rules/nominationAuthorization";
import canonicalParties from "../data/terena_parties.json";

export async function loadTerenaNominationAuthorization(
  db: Db,
  scope: { electionId: ObjectId; nativePartyId: ObjectId; canonicalPartyId: string }
) {
  const row = await electionsCollection(db).findOne(
    { _id: scope.electionId, countryId: "TER", electionType: "president" },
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

/** The caller supplies an authenticated actor or an explicitly exercised native NPC decision. */
export async function authorizeTerenaNominationContest(
  db: Db,
  input: {
    electionId: ObjectId;
    partyId: ObjectId;
    receiptId: ObjectId;
    actor: { kind: "npp" | "player"; id: ObjectId };
  },
  now: Date
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime()))
    throw new Error("Invalid nomination authorization timestamp");
  return withSessionDb(db, async (tx) => {
    const [party, election, state, person] = await Promise.all([
      politicalPartiesCollection(tx).findOne({ _id: input.partyId, countryId: "TER" }),
      electionsCollection(tx).findOne({
        _id: input.electionId,
        countryId: "TER",
        electionType: "president",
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
    const chairIdentity = party.chairId
      ? `player:${party.chairId}`
      : party.chairNppId
        ? `npp:${party.chairNppId}`
        : null;
    const authorization = buildTerenaNominationAuthorization({
      receiptId: input.receiptId.toHexString(),
      electionId: input.electionId.toHexString(),
      nativePartyId: input.partyId.toHexString(),
      canonicalPartyId: canonical.id,
      actorIdentity: `${input.actor.kind}:${input.actor.id}`,
      chairIdentity,
      activeMember: person?.party === String(party.sequentialId),
      turn: state.currentTurn,
      civilDate: terenaCivilDateAtTurn(state.currentTurn, state.startingYear, {
        preIterationActive: state.preIteration?.active,
        preIterationTurns: state.preIterationTurns,
      }),
      pollDate: election.terenaPresidentialMandate.pollDate,
      at: now.toISOString(),
    });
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
        : { chairId: input.actor.id };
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
