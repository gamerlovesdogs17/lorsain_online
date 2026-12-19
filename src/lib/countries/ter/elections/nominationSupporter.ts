import type { Db, ObjectId } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateTurn,
} from "../rules/presidentialElection";
import { terenaNominationFilingWindow } from "../rules/nomination";
import { buildTerenaCivicSupporterRegistration } from "../rules/nominationSupporter";
import { loadTerenaNominationAuthorization } from "./nominationAuthorization";
import geography from "../data/terena_geography.json";

/** Supporter registration is a native receipt and does not grant membership or resources. */
export async function registerTerenaCivicSupporter(input: {
  db: Db;
  candidateId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
  receiptId: ObjectId;
  now: Date;
}) {
  const { db, actor, now } = input;
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid supporter registration timestamp");
  return withSessionDb(db, async (tx) => {
    const [candidate, state, person] = await Promise.all([
      electionCandidatesCollection(tx).findOne({
        _id: input.candidateId,
        countryId: "TER",
        status: "active",
      }),
      gameStateCollection(tx).findOne({ _id: "current" }),
      actor.kind === "npp"
        ? nppsCollection(tx).findOne(
            { _id: actor.id, countryId: "TER", retiredAt: null },
            { projection: { homeState: 1 } }
          )
        : charactersCollection(tx).findOne(
            { _id: actor.id, countryId: "TER" },
            { projection: { homeState: 1 } }
          ),
    ]);
    const application = candidate?.terenaNomination;
    if (
      !candidate ||
      !application ||
      application.stage !== "application" ||
      !application.authorityReceiptId ||
      application.canonicalPartyId !== "PARTY_CR" ||
      !person?.homeState ||
      state?.preset !== "2028-default" ||
      state.startingYear !== 2028
    )
      throw new Error(
        "Supporter registration requires an active Civic Reform application and current resident"
      );
    const [election, party] = await Promise.all([
      electionsCollection(tx).findOne({
        _id: candidate.electionId,
        countryId: "TER",
        electionType: "president",
      }),
      politicalPartiesCollection(tx).findOne(
        {
          countryId: "TER",
          sequentialId: Number(candidate.party),
          regimeStatus: { $ne: "banned" },
        },
        { projection: { sequentialId: 1 } }
      ),
    ]);
    if (
      !election ||
      !party ||
      election.state !== "TER" ||
      election.totalSeats !== 1 ||
      election.conversionTerms
    )
      throw new Error("Native presidential contest or party is unavailable");
    assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
    if (
      election.terenaPresidentialMandate.certification ||
      !terenaNominationFilingWindow({
        status: election.status,
        currentTurn: state.currentTurn,
        primaryEndTurn: election.primaryEndTurn,
        pollTurn: terenaCivilDateTurn(
          election.terenaPresidentialMandate.pollDate,
          state.startingYear
        ),
        processing: state.isProcessing === true,
      })
    )
      throw new Error("The civic supporter registration window is closed");
    const authorization = await loadTerenaNominationAuthorization(tx, {
      electionId: election._id,
      nativePartyId: party._id,
      canonicalPartyId: application.canonicalPartyId,
    });
    if (authorization?.receiptId !== application.authorityReceiptId)
      throw new Error("The application has no current native contest custody");
    const identity = `${actor.kind}:${actor.id.toHexString()}`;
    const candidateIdentity = `${candidate.isNPP ? "npp" : "player"}:${candidate.isNPP ? candidate.nppId : candidate.characterId}`;
    const registration = buildTerenaCivicSupporterRegistration({
      receiptId: input.receiptId.toHexString(),
      identity,
      candidateIdentity,
      canonicalPartyId: application.canonicalPartyId,
      contestReceiptId: authorization.receiptId,
      provinceId: person.homeState,
      residents: new Map([[identity, person.homeState]]),
      provinces: geography.provinces.map((row) => row.id),
      turn: state.currentTurn,
      at: now.toISOString(),
    });
    const key = `supporter:${identity}`;
    const existing = application.supporterRegistrations?.[key];
    if (existing) {
      if (
        existing.receiptId !== registration.receiptId ||
        existing.identity !== registration.identity ||
        existing.candidateIdentity !== registration.candidateIdentity ||
        existing.canonicalPartyId !== registration.canonicalPartyId ||
        existing.contestReceiptId !== registration.contestReceiptId ||
        existing.provinceId !== registration.provinceId
      )
        throw new Error("Civic supporter registration already has a different native receipt");
      return { applied: false, registration: existing };
    }
    const partyFence = await politicalPartiesCollection(tx).updateOne(
      { _id: party._id, countryId: "TER", regimeStatus: { $ne: "banned" } },
      { $inc: { nominationAuthorizationRevision: 1 } }
    );
    if (partyFence.matchedCount !== 1)
      throw new Error("Supporter registration party custody changed");
    const memberFilter = { _id: actor.id, countryId: "TER" as const };
    const residentFence =
      actor.kind === "npp"
        ? await nppsCollection(tx).updateOne(
            { ...memberFilter, retiredAt: null },
            { $inc: { nominationSupportRevision: 1 } }
          )
        : await charactersCollection(tx).updateOne(memberFilter, {
            $inc: { nominationSupportRevision: 1 },
          });
    if (residentFence.matchedCount !== 1)
      throw new Error("Supporter registration residency changed");
    const fenced = await electionsCollection(tx).updateOne(
      { _id: election._id, status: election.status, primaryEndTurn: election.primaryEndTurn },
      { $inc: { primarySnapshotRevision: 1 }, $set: { updatedAt: now } }
    );
    if (fenced.matchedCount !== 1)
      throw new Error("Supporter registration contest custody changed");
    const saved = await electionCandidatesCollection(tx).updateOne(
      {
        _id: candidate._id,
        status: "active",
        party: candidate.party,
        "terenaNomination.authorityReceiptId": authorization.receiptId,
        [`terenaNomination.supporterRegistrations.${key}`]: { $exists: false },
      },
      { $set: { [`terenaNomination.supporterRegistrations.${key}`]: registration } }
    );
    if (saved.matchedCount !== 1)
      throw new Error("Supporter registration application custody changed");
    return { applied: true, registration };
  });
}
