import type { Db, ObjectId } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import { buildTerenaCivicSupporterRegistration } from "../rules/nominationSupporter";
import {
  fenceTerenaNominationContest,
  fenceTerenaNominationParty,
  fenceTerenaNominationSupporter,
  loadTerenaNominationFilingContest,
} from "./nominationCustody";
import geography from "../data/terena_geography.json";

/** Supporter registration is a native receipt and does not grant membership or resources. */
export async function registerTerenaCivicSupporter(input: {
  db: Db;
  candidateId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
  receiptId: ObjectId;
  now: Date;
  options?: { turn?: number; allowProcessing?: boolean };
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
    const { election, party, authorization } = await loadTerenaNominationFilingContest(tx, {
      candidate,
      application,
      state,
      options: input.options,
    });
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
      turn: input.options?.turn ?? state.currentTurn,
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
    await fenceTerenaNominationParty(tx, party, now);
    await fenceTerenaNominationSupporter(tx, actor, undefined);
    await fenceTerenaNominationContest(tx, election, now);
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
