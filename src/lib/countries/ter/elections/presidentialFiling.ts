import { ObjectId, type Db } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { getExecutiveTermsServed } from "@/lib/elections/executiveTermLimits";
import { DEFAULT_CANDIDATE_SUPPORT } from "@/lib/elections/engine/electionFormulaFactors";
import { createInitialCampaign } from "@/lib/campaigns/createInitialCampaign";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateAtTurn,
  terenaCivilDateTurn,
} from "../rules/presidentialElection";
import {
  terenaHasPriorPublicService,
  terenaPresidentialEligibilityWithOrder,
} from "../rules/constitutionalLaw";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import {
  terenaNominationFilingWindow,
  TERENA_DEVELOPMENT_NOMINATION_POLICY,
} from "../rules/nomination";
import { loadTerenaNominationAuthorization } from "./nominationAuthorization";
import parties from "../data/terena_parties.json";
import type { CountryCandidateFilingProvider } from "../../contract";
import { recordTerenaNominationSupport } from "./nominationSupport";
import { registerTerenaCivicSupporter } from "./nominationSupporter";
import {
  castTerenaNominationBallot,
  certifyTerenaNomination,
  freezeTerenaNominationRoll,
} from "./nominationRolls";
import { inspectTerenaNominationApplication } from "./nominationApplication";
import { TER_ASSEMBLY_CANDIDATE_FILING } from "./assemblyFiling";

export const TER_CANDIDATE_FILING: Record<string, CountryCandidateFilingProvider> = {
  ...TER_ASSEMBLY_CANDIDATE_FILING,
  president: {
    inspectNominationApplication: inspectTerenaNominationApplication,
    recordNominationSupport: recordTerenaNominationSupport,
    registerCivicSupporter: registerTerenaCivicSupporter,
    freezeNominationRoll: freezeTerenaNominationRoll,
    castNominationBallot: castTerenaNominationBallot,
    certifyNomination: certifyTerenaNomination,
    register: registerTerenaPresidentialFiling,
    confirmation: (name) => `${name} has filed a presidential candidacy application.`,
  },
};

export async function registerTerenaPresidentialFiling(input: {
  db: Db;
  electionId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
  now: Date;
  options?: { turn?: number; allowProcessing?: boolean };
}) {
  const { db, electionId, actor, now } = input;
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid candidacy filing timestamp");
  const refuse = (message: string) => ({ allowed: false as const, message });
  return withSessionDb(db, async (tx) => {
    const [election, state, person, order] = await Promise.all([
      electionsCollection(tx).findOne({
        _id: electionId,
        countryId: "TER",
        electionType: { $in: ["president", "special_president"] },
      }),
      gameStateCollection(tx).findOne({ _id: "current" }),
      actor.kind === "npp"
        ? nppsCollection(tx).findOne(
            { _id: actor.id, countryId: "TER", retiredAt: null },
            {
              projection: {
                name: 1,
                party: 1,
                currentOffice: 1,
                careerHistory: 1,
                executiveTermsServed: 1,
                terenaPresidentialFacts: 1,
              },
            }
          )
        : charactersCollection(tx).findOne(
            { _id: actor.id, countryId: "TER" },
            {
              projection: {
                name: 1,
                party: 1,
                currentOffice: 1,
                careerHistory: 1,
                executiveTermsServed: 1,
                terenaPresidentialFacts: 1,
              },
            }
          ),
      readTerenaConstitutionalOrder(tx),
    ]);
    if (
      !election ||
      election.state !== "TER" ||
      election.totalSeats !== 1 ||
      election.conversionTerms ||
      state?.preset !== "2028-default" ||
      state.startingYear !== 2028
    )
      return refuse("This presidential contest is unavailable.");
    assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
    const mandate = election.terenaPresidentialMandate;
    const currentTurn = input.options?.turn ?? state.currentTurn;
    const processing = input.options?.allowProcessing ? false : state.isProcessing === true;
    if (
      mandate.certification ||
      !terenaNominationFilingWindow({
        status: election.status,
        currentTurn,
        primaryEndTurn: election.primaryEndTurn,
        pollTurn: terenaCivilDateTurn(mandate.pollDate, state.startingYear),
        processing,
      })
    )
      return refuse("Candidate filing is closed or its nomination schedule is unavailable.");
    if (!person) return refuse("An active Terenan political identity is required.");
    const eligibility = terenaPresidentialEligibilityWithOrder(
      {
        facts: person.terenaPresidentialFacts,
        pollDate: mandate.pollDate,
        asOfDate: terenaCivilDateAtTurn(currentTurn, state.startingYear, {
          preIterationActive: state.preIteration?.active,
          preIterationTurns: state.preIterationTurns,
        }),
        electedTerms: getExecutiveTermsServed(person, "TER"),
        activeDuties: person.currentOffice ? [person.currentOffice.type] : [],
        priorPublicService: terenaHasPriorPublicService(
          person as {
            careerHistory?: readonly { type?: string; office?: unknown }[];
            currentOffice?: unknown;
          }
        ),
      },
      order
    );
    if (!eligibility.eligible)
      return refuse(`Presidential eligibility is incomplete: ${eligibility.gaps.join("; ")}`);
    let canonicalPartyId = "PARTY_IND",
      authorityReceiptId: string | undefined;
    if (person.party !== "independent") {
      const party = await politicalPartiesCollection(tx).findOne(
        { countryId: "TER", sequentialId: Number(person.party), regimeStatus: { $ne: "banned" } },
        { projection: { name: 1 } }
      );
      const canonical = parties.parties.find((row) => row.name === party?.name);
      if (!party || !canonical)
        return refuse("An existing unbanned party or independent qualification is required.");
      const authorization = await loadTerenaNominationAuthorization(tx, {
        electionId,
        nativePartyId: party._id,
        canonicalPartyId: canonical.id,
      });
      if (!authorization)
        return refuse(
          "Your party must authorize this nomination contest before candidates can file."
        );
      canonicalPartyId = canonical.id;
      authorityReceiptId = authorization.receiptId;
    }
    const existing = await electionCandidatesCollection(tx).findOne({
      electionId,
      characterId: actor.id,
    });
    if (existing) {
      if (
        existing.status !== "active" ||
        existing.party !== person.party ||
        !!existing.isNPP !== (actor.kind === "npp") ||
        existing.terenaNomination?.canonicalPartyId !== canonicalPartyId ||
        existing.terenaNomination.authorityReceiptId !== authorityReceiptId
      )
        return refuse(
          "This person's previous candidacy requires its withdrawal or re-entry procedure."
        );
      return { allowed: true as const, applied: false, insertedId: existing._id };
    }
    const fenced = await electionsCollection(tx).updateOne(
      {
        _id: electionId,
        countryId: "TER",
        status: election.status,
        primaryEndTurn: election.primaryEndTurn,
      },
      { $inc: { primarySnapshotRevision: 1 }, $set: { updatedAt: now } }
    );
    if (fenced.matchedCount !== 1) throw new Error("Native nomination filing custody changed");
    const id = new ObjectId();
    await electionCandidatesCollection(tx).insertOne({
      _id: id,
      electionId,
      countryId: "TER",
      characterId: actor.id,
      ...(actor.kind === "npp" ? { isNPP: true, nppId: actor.id } : {}),
      characterName: person.name,
      party: person.party,
      status: "active",
      support: DEFAULT_CANDIDATE_SUPPORT,
      enteredAt: now,
      terenaNomination: {
        stage: "application",
        policy: TERENA_DEVELOPMENT_NOMINATION_POLICY,
        canonicalPartyId,
        ...(authorityReceiptId ? { authorityReceiptId } : {}),
        filedTurn: currentTurn,
        factsSource: person.terenaPresidentialFacts!.source,
        pollDate: mandate.pollDate,
        ageOnPollDay: eligibility.ageOnPollDay!,
      },
    });
    await createInitialCampaign({
      db: tx,
      electionId,
      candidateId: actor.id,
      candidateIsNPP: actor.kind === "npp",
      party: person.party,
      now,
    });
    return { allowed: true as const, applied: true, insertedId: id };
  });
}
