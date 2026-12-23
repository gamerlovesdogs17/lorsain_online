import { ObjectId, type Db } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { getExecutiveTermsServed } from "@/lib/elections/executiveTermLimits";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateAtTurn,
} from "../rules/presidentialElection";
import {
  terenaHasPriorPublicService,
  terenaPresidentialEligibilityWithOrder,
} from "../rules/constitutionalLaw";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import { inspectTerenaNominationEvidence } from "../rules/nominationApplication";
import { terenaCivicSupporterRegistrationQualifies } from "../rules/nominationSupporter";
import { loadTerenaNominationAuthorization } from "./nominationAuthorization";
import canonicalParties from "../data/terena_parties.json";
import geography from "../data/terena_geography.json";

/** Entry qualification reads current records and does not freeze a roll or certify a nominee. */
export async function inspectTerenaNominationApplication(input: { db: Db; candidateId: ObjectId }) {
  assertTerenaConstitutionalTarget(input.db);
  return withSessionDb(input.db, (tx) =>
    inspectTerenaNominationApplicationInTransaction(tx, input.candidateId)
  );
}

/** The caller must already hold the native transaction for this read-only inspection. */
export async function inspectTerenaNominationApplicationInTransaction(
  tx: Db,
  candidateId: ObjectId,
  currentTurnOverride?: number
) {
  const [candidate, state] = await Promise.all([
    electionCandidatesCollection(tx).findOne({
      _id: candidateId,
      countryId: "TER",
      status: "active",
    }),
    gameStateCollection(tx).findOne({ _id: "current" }),
  ]);
  const application = candidate?.terenaNomination;
  if (!candidate || !application || state?.preset !== "2028-default" || state.startingYear !== 2028)
    throw new Error("Nomination inspection requires an existing native application");
  const currentTurn = currentTurnOverride ?? state.currentTurn;
  const [election, party, person, order] = await Promise.all([
    electionsCollection(tx).findOne({
      _id: candidate.electionId,
      countryId: "TER",
      electionType: { $in: ["president", "special_president"] },
    }),
    politicalPartiesCollection(tx).findOne(
      {
        countryId: "TER",
        sequentialId: Number(candidate.party),
        regimeStatus: { $ne: "banned" },
      },
      { projection: { name: 1 } }
    ),
    candidate.isNPP
      ? nppsCollection(tx).findOne(
          { _id: candidate.nppId!, countryId: "TER", retiredAt: null },
          {
            projection: {
              party: 1,
              currentOffice: 1,
              careerHistory: 1,
              executiveTermsServed: 1,
              terenaPresidentialFacts: 1,
            },
          }
        )
      : charactersCollection(tx).findOne(
          { _id: candidate.characterId, countryId: "TER" },
          {
            projection: {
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
    election.conversionTerms
  )
    throw new Error("Nomination inspection requires exact native presidential scope");
  if (
    !party ||
    !person ||
    person.party !== candidate.party ||
    canonicalParties.parties.find((p) => p.name === party.name)?.id !== application.canonicalPartyId
  )
    throw new Error("Nomination inspection has no current native party or candidate custody");
  assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
  const [authorization, npps, players, officials, organizations] = await Promise.all([
    loadTerenaNominationAuthorization(tx, {
      electionId: election._id,
      nativePartyId: party._id,
      canonicalPartyId: application.canonicalPartyId,
    }),
    nppsCollection(tx)
      .find(
        { countryId: "TER", party: candidate.party, retiredAt: null },
        { projection: { _id: 1 } }
      )
      .toArray(),
    charactersCollection(tx)
      .find({ countryId: "TER", party: candidate.party }, { projection: { _id: 1 } })
      .toArray(),
    electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", officeType: "terAssembly", party: candidate.party },
        { projection: { isNPP: 1, nppId: 1, characterId: 1 } }
      )
      .toArray(),
    statePartyOrgCollection(tx)
      .find({ countryId: "TER", partyId: candidate.party }, { projection: { stateId: 1 } })
      .toArray(),
  ]);
  const legalEligibility = terenaPresidentialEligibilityWithOrder(
    {
      facts: person.terenaPresidentialFacts,
      pollDate: election.terenaPresidentialMandate.pollDate,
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
  const candidateIdentity = `${candidate.isNPP ? "npp" : "player"}:${candidate.isNPP ? candidate.nppId : candidate.characterId}`;
  const registrations = Object.values(application.supporterRegistrations ?? {});
  const supporterNppIds: ObjectId[] = [];
  const supporterPlayerIds: ObjectId[] = [];
  for (const row of registrations) {
    const [kind, id] = row.identity.split(":");
    if (!/^[a-f\d]{24}$/.test(id ?? "")) continue;
    if (kind === "npp") supporterNppIds.push(new ObjectId(id));
    else if (kind === "player") supporterPlayerIds.push(new ObjectId(id));
  }
  const [supporterNpps, supporterPlayers] = await Promise.all([
    supporterNppIds.length
      ? nppsCollection(tx)
          .find(
            { _id: { $in: supporterNppIds }, countryId: "TER", retiredAt: null },
            { projection: { _id: 1, homeState: 1 } }
          )
          .toArray()
      : [],
    supporterPlayerIds.length
      ? charactersCollection(tx)
          .find(
            { _id: { $in: supporterPlayerIds }, countryId: "TER" },
            { projection: { _id: 1, homeState: 1 } }
          )
          .toArray()
      : [],
  ]);
  const residents = new Map<string, string>([
    ...supporterNpps.map((p) => [`npp:${p._id}`, p.homeState] as const),
    ...supporterPlayers.map((p) => [`player:${p._id}`, p.homeState] as const),
  ]);
  const provinceIds = geography.provinces.map((p) => p.id);
  const scope = {
    candidateIdentity,
    canonicalPartyId: application.canonicalPartyId,
    contestReceiptId: application.authorityReceiptId!,
    filedTurn: application.filedTurn,
    currentTurn,
    provinceIds,
    residents,
  };
  const registeredSupporter = registrations.some((row) =>
    terenaCivicSupporterRegistrationQualifies(row, scope)
  );
  const qualifiedSupporters = [
    ...new Set(
      registrations
        .filter((row) => terenaCivicSupporterRegistrationQualifies(row, scope))
        .map((row) => row.identity)
    ),
  ].sort();
  const inspected = inspectTerenaNominationEvidence({
    candidateIdentity,
    canonicalPartyId: application.canonicalPartyId,
    contestReceiptId: application.authorityReceiptId,
    filedTurn: application.filedTurn,
    currentTurn,
    legalEligibility,
    authorization,
    support: Object.values(application.support ?? {}),
    members: [...npps.map((p) => `npp:${p._id}`), ...players.map((p) => `player:${p._id}`)],
    caucus: officials.flatMap((o) =>
      o.isNPP && o.nppId
        ? [`npp:${o.nppId}`]
        : !o.isNPP && o.characterId
          ? [`player:${o.characterId}`]
          : []
    ),
    organizations: organizations.map((o) => ({ id: o._id, provinceId: o.stateId })),
    provinceIds,
    registeredSupporter,
  });
  return { ...inspected, candidateIdentity, qualifiedSupporters };
}
