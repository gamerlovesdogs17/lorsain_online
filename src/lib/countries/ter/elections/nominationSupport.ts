import type { Db, ObjectId } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { partyChairAuthority } from "@/lib/parties/rules/chairAuthority";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  buildTerenaNominationSupport,
  type TerenaNominationSupport,
} from "../rules/nominationSupport";
import {
  fenceTerenaNominationContest,
  fenceTerenaNominationParty,
  fenceTerenaNominationSupporter,
  loadTerenaNominationFilingContest,
} from "./nominationCustody";
import geography from "../data/terena_geography.json";

/** Callers supply an authenticated actor or an explicitly exercised native NPC decision. */
export async function recordTerenaNominationSupport(input: {
  db: Db;
  candidateId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
  receiptId: ObjectId;
  kind: TerenaNominationSupport["kind"];
  provinceId?: string;
  now: Date;
  options?: { turn?: number; allowProcessing?: boolean };
}) {
  const { db, actor, now } = input;
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid nomination support timestamp");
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
            { projection: { party: 1 } }
          )
        : charactersCollection(tx).findOne(
            { _id: actor.id, countryId: "TER" },
            { projection: { party: 1 } }
          ),
    ]);
    const application = candidate?.terenaNomination;
    if (
      !candidate ||
      !application ||
      application.stage !== "application" ||
      !application.authorityReceiptId ||
      !person ||
      person.party !== candidate.party ||
      state?.preset !== "2028-default" ||
      state.startingYear !== 2028
    )
      throw new Error(
        "Support requires an active authorized party application and current membership"
      );
    const { election, party, authorization } = await loadTerenaNominationFilingContest(tx, {
      candidate,
      application,
      state,
      options: input.options,
    });
    const [mandate, organization] = await Promise.all([
      input.kind === "caucus"
        ? electedOfficialsCollection(tx).findOne(
            {
              countryId: "TER",
              officeType: "terAssembly",
              party: candidate.party,
              ...(actor.kind === "npp"
                ? { isNPP: true, nppId: actor.id }
                : { isNPP: { $ne: true }, characterId: actor.id }),
            },
            { projection: { _id: 1 } }
          )
        : null,
      input.kind === "provincial" && input.provinceId
        ? statePartyOrgCollection(tx).findOne(
            {
              countryId: "TER",
              partyId: candidate.party,
              stateId: input.provinceId,
            },
            { projection: { stateId: 1, chairId: 1, viceChairId: 1 } }
          )
        : null,
    ]);
    const provincialAuthority = organization
      ? input.actor.kind === "npp"
        ? organization.chairId?.equals(actor.id) ||
          (!organization.chairId && organization.viceChairId?.equals(actor.id))
          ? { kind: "npp" as const, id: actor.id.toHexString(), acting: false }
          : null
        : partyChairAuthority({
            chairId: organization.chairId?.toHexString() ?? null,
            viceChairId: organization.viceChairId?.toHexString() ?? null,
          })
      : null;
    const identity = `${actor.kind}:${actor.id.toHexString()}`;
    const receipt = buildTerenaNominationSupport({
      receiptId: input.receiptId.toHexString(),
      identity,
      candidateIdentity: `${candidate.isNPP ? "npp" : "player"}:${candidate.isNPP ? candidate.nppId : candidate.characterId}`,
      canonicalPartyId: application.canonicalPartyId,
      contestReceiptId: authorization.receiptId,
      kind: input.kind,
      activeMember: true,
      assemblyMember: !!mandate,
      ...(organization
        ? {
            organization: {
              id: organization._id,
              provinceId: organization.stateId,
              authorized:
                geography.provinces.some((p) => p.id === organization.stateId) &&
                provincialAuthority?.kind === actor.kind &&
                provincialAuthority.id === actor.id.toHexString(),
            },
          }
        : {}),
      turn: input.options?.turn ?? state.currentTurn,
      at: now.toISOString(),
    });
    const key =
      input.kind === "provincial"
        ? `provincial:${receipt.provinceId}`
        : `${input.kind}:${identity}`;
    const existing = application.support?.[key];
    if (existing) {
      if (
        existing.receiptId !== receipt.receiptId ||
        existing.identity !== receipt.identity ||
        existing.contestReceiptId !== receipt.contestReceiptId ||
        existing.kind !== receipt.kind ||
        existing.organizationId !== receipt.organizationId ||
        existing.provinceId !== receipt.provinceId
      )
        throw new Error("Nomination support already has a different native receipt");
      return { applied: false, receipt: existing };
    }
    await fenceTerenaNominationParty(tx, party, now);
    await fenceTerenaNominationSupporter(tx, actor, candidate.party);
    if (mandate) {
      const officeFence = await electedOfficialsCollection(tx).updateOne(
        {
          _id: mandate._id,
          party: candidate.party,
          ...(actor.kind === "npp"
            ? { isNPP: true, nppId: actor.id }
            : { isNPP: { $ne: true }, characterId: actor.id }),
        },
        { $inc: { directiveRevision: 1 } }
      );
      if (officeFence.matchedCount !== 1) throw new Error("Nomination support mandate changed");
    }
    if (organization) {
      const organizationFence = await statePartyOrgCollection(tx).updateOne(
        {
          _id: organization._id,
          chairId: organization.chairId,
          viceChairId: organization.viceChairId,
        },
        { $inc: { nominationSupportRevision: 1 } }
      );
      if (organizationFence.matchedCount !== 1)
        throw new Error("Provincial support authority changed");
    }
    await fenceTerenaNominationContest(tx, election, now);
    const saved = await electionCandidatesCollection(tx).updateOne(
      {
        _id: candidate._id,
        status: "active",
        party: candidate.party,
        "terenaNomination.authorityReceiptId": authorization.receiptId,
        [`terenaNomination.support.${key}`]: { $exists: false },
      },
      { $set: { [`terenaNomination.support.${key}`]: receipt } }
    );
    if (saved.matchedCount !== 1) throw new Error("Nomination support application custody changed");
    return { applied: true, receipt };
  });
}
