import type { Db } from "mongodb";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionVoteTalliesCollection } from "@/lib/db/repositories/electionVoteTallies";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { suspendTerenaActingDuties, restoreTerenaActingDuties } from "../actingDuties";
import { countPrStv, validateRankedBallots } from "@/lib/elections/rules/prStv";
import { loadGeneralElectionCandidates } from "@/lib/elections/resolution/generalResolutionCandidates";
import { seatPresidentialExecutive } from "@/lib/elections/resolution/presidentExecutiveSeating";
import { getExecutiveTermsServed } from "@/lib/elections/executiveTermLimits";
import type { Election } from "@/lib/db/types/election";
import type { Character } from "@/lib/db/types/character";
import type { ElectionVoteTally } from "@/lib/db/types/voteTally";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import canonicalParties from "../data/terena_parties.json";
import { terenaNominationRule } from "../rules/nomination";
import { terenaNominationAuthorizationCovers } from "../rules/nominationAuthorization";
import type { TerenaPresidentialFacts } from "../rules/presidentialEligibility";
import {
  terenaHasPriorPublicService,
  terenaPresidentialEligibilityWithOrder,
  terenaPresidentialTermLimit,
} from "../rules/constitutionalLaw";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateReached,
  terenaPresidentialTermEnd,
  terenaPresidentialCycle,
  terenaSpecialPresidentialCycle,
  terenaCivilDateAtTurn,
  assertTerenaPresidentElectContinuity,
} from "../rules/presidentialElection";

function countDigest(
  tally: Pick<ElectionVoteTally, "rankedBallots" | "totalVotes" | "prStvResult">,
  election: Election
) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        scope: {
          id: election._id.toHexString(),
          cycle: election.cycle,
          pollDate: election.terenaPresidentialMandate?.pollDate,
          assumptionDate: election.terenaPresidentialMandate?.assumptionDate,
        },
        ballots: tally.rankedBallots,
        votes: Object.entries(tally.totalVotes).sort(([a], [b]) => a.localeCompare(b)),
        count: tally.prStvResult,
      })
    )
    .digest("hex");
}

async function eligibleField(
  db: Db,
  election: Election,
  tally: ElectionVoteTally,
  asOfDate: string
) {
  const order = await readTerenaConstitutionalOrder(db);
  const loaded = await loadGeneralElectionCandidates({
    db,
    election,
    tally,
    effectiveVotes: { ...tally.totalVotes },
    totalVotesCast: Object.values(tally.totalVotes).reduce((s, n) => s + n, 0),
    isPrStv: true,
    isJapanMixedShugiin: false,
    bgOrdinaryCandidateSeats: undefined,
    devolutionBonusContext: null,
    includeWithdrawn: true,
  });
  const [players, npps] = await Promise.all([
    charactersCollection(db)
      .find(
        { _id: { $in: loaded.candidates.filter((c) => !c.isNPP).map((c) => c.characterId) } },
        {
          projection: {
            countryId: 1,
            careerHistory: 1,
            executiveTermsServed: 1,
            currentOffice: 1,
            terenaPresidentialFacts: 1,
          },
        }
      )
      .toArray(),
    nppsCollection(db)
      .find(
        {
          _id: { $in: loaded.candidates.filter((c) => c.isNPP && c.nppId).map((c) => c.nppId!) },
          retiredAt: null,
        },
        {
          projection: {
            countryId: 1,
            executiveTermsServed: 1,
            currentOffice: 1,
            terenaPresidentialFacts: 1,
            lastExecutiveTermElectionId: 1,
          },
        }
      )
      .toArray(),
  ]);
  const holders = new Map<
    string,
    Pick<Character, "careerHistory" | "executiveTermsServed"> & {
      countryId?: string;
      facts?: TerenaPresidentialFacts;
      activeDuties: string[];
      priorPublicService: boolean;
      currentElectionCounted: boolean;
    }
  >([
    ...players.map(
      (p) =>
        [
          `player:${p._id}`,
          {
            countryId: p.countryId,
            careerHistory: p.careerHistory,
            executiveTermsServed: p.executiveTermsServed,
            facts: p.terenaPresidentialFacts,
            activeDuties: p.currentOffice ? [p.currentOffice.type] : [],
            priorPublicService: terenaHasPriorPublicService(p),
            currentElectionCounted: !!p.careerHistory?.some(
              (event) =>
                event.type === "elected" &&
                event.isActing !== true &&
                event.office?.type === "president" &&
                event.electionId === election._id.toHexString()
            ),
          },
        ] as const
    ),
    ...npps.map(
      (p) =>
        [
          `npp:${p._id}`,
          {
            countryId: p.countryId,
            careerHistory: undefined,
            executiveTermsServed: p.executiveTermsServed,
            facts: p.terenaPresidentialFacts,
            activeDuties: p.currentOffice ? [p.currentOffice.type] : [],
            priorPublicService: terenaHasPriorPublicService(
              p as {
                careerHistory?: readonly { type?: string; office?: unknown }[];
                currentOffice?: unknown;
              }
            ),
            currentElectionCounted: p.lastExecutiveTermElectionId === election._id.toHexString(),
          },
        ] as const
    ),
  ]);
  const eligibilityGaps: string[] = [];
  const candidates = loaded.candidates.filter((c) => {
    const identity = `${c.isNPP ? "npp" : "player"}:${c.isNPP ? c.nppId : c.characterId}`;
    const holder = holders.get(identity);
    if (
      !holder ||
      holder.countryId !== "TER" ||
      loaded.ineligibleCandidateIds.has(c._id.toHexString())
    )
      return false;
    const mandate = election.terenaPresidentialMandate!;
    if (mandate.certification && mandate.certification.winnerCandidateId !== c._id.toHexString())
      return true;
    const alreadyCounted =
      !!mandate.assumedAt &&
      mandate.certification?.winnerIdentity === identity &&
      holder.currentElectionCounted;
    const countedTerms = Math.max(
      0,
      getExecutiveTermsServed(holder, "TER") - (alreadyCounted ? 1 : 0)
    );
    const termLimit = terenaPresidentialTermLimit(order);
    if (!alreadyCounted && termLimit > 0 && countedTerms >= termLimit) return false;
    const eligibility = terenaPresidentialEligibilityWithOrder(
      {
        facts: holder.facts,
        pollDate: mandate.pollDate,
        asOfDate,
        electedTerms: countedTerms,
        activeDuties: holder.activeDuties,
        priorPublicService: holder.priorPublicService,
        enforceTermLimit: false,
      },
      order
    );
    eligibilityGaps.push(...eligibility.gaps);
    return eligibility.eligible;
  });
  if (eligibilityGaps.length)
    throw new Error(
      `Terena presidential public-law eligibility is incomplete: ${[...new Set(eligibilityGaps)].join("; ")}`
    );
  const partyCandidates = candidates.filter(
    (candidate) => candidate.party && candidate.party !== "independent"
  );
  const partySequentialIds = [
    ...new Set(partyCandidates.map((candidate) => Number(candidate.party))),
  ];
  const [partyRows, authorizationRow] = await Promise.all([
    partySequentialIds.length
      ? politicalPartiesCollection(db)
          .find(
            { countryId: "TER", sequentialId: { $in: partySequentialIds } },
            { projection: { name: 1, sequentialId: 1 } }
          )
          .toArray()
      : [],
    partySequentialIds.length
      ? electionsCollection(db).findOne(
          { _id: election._id, countryId: "TER" },
          { projection: { terenaNominationAuthorizations: 1 } }
        )
      : null,
  ]);
  const partyBySequentialId = new Map(partyRows.map((row) => [row.sequentialId, row]));
  const certifiedCandidates: typeof candidates = [];
  const seenParties = new Set<string>();
  const certifiedParties = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate.party || candidate.party === "independent") {
      certifiedCandidates.push(candidate);
      continue;
    }
    const party = partyBySequentialId.get(Number(candidate.party));
    const canonical = canonicalParties.parties.find((row) => row.name === party?.name);
    if (!canonical) throw new Error("Terena presidential candidate has no canonical native party");
    const rule = terenaNominationRule(canonical.id);
    const rawAuthorization =
      authorizationRow?.terenaNominationAuthorizations?.[party!._id.toHexString()];
    const authorization = terenaNominationAuthorizationCovers(rawAuthorization, {
      electionId: election._id.toHexString(),
      nativePartyId: party!._id.toHexString(),
      canonicalPartyId: canonical.id,
    })
      ? rawAuthorization
      : undefined;
    if (!authorization?.certification)
      throw new Error(
        authorization
          ? authorization.delegateRoll
            ? "Terena authorized party contest still requires actual nomination ballots and certification"
            : "Terena authorized party contest still requires actual delegate appointment, nomination ballots and certification"
          : `Terena party candidacy requires native ${rule.method} nomination authorization and certification`
      );
    seenParties.add(canonical.id);
    if (authorization.certification.nomineeCandidateId !== candidate._id.toHexString()) continue;
    certifiedParties.add(canonical.id);
    certifiedCandidates.push(candidate);
  }
  if ([...seenParties].some((partyId) => !certifiedParties.has(partyId)))
    throw new Error("Certified Terena party nominee is not on the native ballot");
  const identities = certifiedCandidates.map(
    (c) => `${c.isNPP ? "npp" : "player"}:${c.isNPP ? c.nppId : c.characterId}`
  );
  if (new Set(identities).size !== identities.length)
    throw new Error("Terena presidential candidates must have distinct native holder identities");
  return certifiedCandidates;
}

/** Certification freezes the native ranked count; assumption alone changes executive authority. */
export async function processTerenaPresidentialTransition(
  db: Db,
  now: Date,
  inFlightTurn?: number
) {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid presidential processing timestamp");
  return withSessionDb(db, async (tx) => {
    const state = await gameStateCollection(tx).findOne({ _id: "current" });
    if (state?.preset !== "2028-default") return { certified: 0, assumed: 0 };
    if (state.startingYear !== 2028)
      throw new Error("Terena presidential calendar has no opening anchor");
    const turn = inFlightTurn ?? state.currentTurn;
    const clock = {
      preIterationActive: state.preIteration?.active,
      preIterationTurns: state.preIterationTurns,
    };
    const election = await electionsCollection(tx).findOne(
      {
        countryId: "TER",
        electionType: { $in: ["president", "special_president"] },
        status: "completed",
      },
      { sort: { electionYear: 1, cycle: 1, _id: 1 } }
    );
    if (!election) {
      const held = await electionsCollection(tx).findOne({
        countryId: "TER",
        electionType: "president",
        status: "active",
        "terenaPresidentialMandate.ballotHold": { $exists: true },
      });
      if (held) {
        const reason = held.terenaPresidentialMandate?.ballotHold?.reason ?? "unknown reason";
        throw new Error(
          `Terena presidential election cycle ${held.cycle} is on constitutional hold: ${reason}`
        );
      }
      return { certified: 0, assumed: 0 };
    }
    if (election.electionType !== "president" && election.electionType !== "special_president")
      throw new Error("Unsupported Terena presidential ballot type");
    const mandate = election.terenaPresidentialMandate;
    assertTerenaPresidentialMandate(mandate);
    const special = mandate.version === "special-remainder-1";
    const expectedCycle = special
      ? terenaSpecialPresidentialCycle(mandate.special!.regularPoll, state.startingYear)
      : terenaPresidentialCycle(mandate.pollDate, state.startingYear);
    if (
      (election.electionType === "special_president") !== special ||
      election.state !== "TER" ||
      election.totalSeats !== 1 ||
      !Number.isSafeInteger(election.cycle) ||
      election.cycle < 1 ||
      election.conversionTerms ||
      election.electionYear !== Number(mandate.pollDate.slice(0, 4)) ||
      election.cycle !== expectedCycle
    )
      throw new Error("Terena presidential ballot has inconsistent native scope");
    if (!terenaCivilDateReached(mandate.pollDate, turn, state.startingYear, clock))
      return { certified: 0, assumed: 0 };
    const tally = await electionVoteTalliesCollection(tx).findOne({ electionId: election._id });
    if (!tally || tally.countingMethod !== "pr_stv")
      throw new Error("Terena certification requires native cast ranked ballots");
    validateRankedBallots(tally.rankedBallots, tally.totalVotes);
    const candidates = await eligibleField(
      tx,
      election,
      tally,
      terenaCivilDateAtTurn(turn, state.startingYear, clock)
    );
    let certifiedCount = 0;
    if (!mandate.certification) {
      if (tally.finalized)
        throw new Error("Terena tally finalized without native certification custody");
      const count = countPrStv(
        candidates.map((c) => c._id.toHexString()),
        1,
        tally.rankedBallots
      );
      const winner = count.elected[0];
      if (!winner || count.elected.length !== 1)
        throw new Error("Terena presidential count has no unique winner");
      const person = candidates.find((c) => c._id.toHexString() === winner)!;
      const winnerIdentity = `${person.isNPP ? "npp" : "player"}:${person.isNPP ? person.nppId : person.characterId}`;
      const frozen = await electionVoteTalliesCollection(tx).updateOne(
        {
          _id: tally._id,
          finalized: false,
          updatedAt: tally.updatedAt,
          totalVotes: tally.totalVotes,
          rankedBallots: tally.rankedBallots,
        },
        {
          $set: {
            finalized: true,
            prStvResult: count,
            seatsEstimate: count.seats,
            resolutionPath: "pr_stv",
            updatedAt: now,
          },
        }
      );
      if (frozen.matchedCount !== 1)
        throw new Error("Terena ranked tally changed during certification");
      const certified = await electionsCollection(tx).updateOne(
        {
          _id: election._id,
          status: "completed",
          "terenaPresidentialMandate.certification": { $exists: false },
        },
        {
          $set: {
            "terenaPresidentialMandate.certification": {
              winnerCandidateId: winner,
              winnerIdentity,
              countDigest: countDigest({ ...tally, prStvResult: count }, election),
              at: now,
              turn,
            },
            updatedAt: now,
          },
        }
      );
      if (certified.matchedCount !== 1)
        throw new Error("Terena presidential certification custody changed");
      mandate.certification = {
        winnerCandidateId: winner,
        winnerIdentity,
        countDigest: countDigest({ ...tally, prStvResult: count }, election),
        at: now,
        turn,
      };
      tally.prStvResult = count;
      tally.finalized = true;
      certifiedCount = 1;
    }
    if (
      !tally.finalized ||
      tally.prStvResult?.elected[0] !== mandate.certification.winnerCandidateId ||
      countDigest(tally, election) !== mandate.certification.countDigest
    )
      throw new Error("Terena certified winner disagrees with the frozen native count");
    const beforeAssumption = !terenaCivilDateReached(
      mandate.assumptionDate,
      turn,
      state.startingYear,
      clock
    );
    if (beforeAssumption) {
      const office = await electedOfficialsCollection(tx).findOne({
        countryId: "TER",
        officeType: "president",
      });
      if (!office || office.characterId || office.nppId)
        return { certified: certifiedCount, assumed: 0 };
      const vacancy = office.terenaPresidentialVacancy;
      const civilDate = terenaCivilDateAtTurn(turn, state.startingYear, clock);
      assertTerenaPresidentElectContinuity({
        vacancy,
        mandate,
        officeId: office._id.toHexString(),
        turn,
        civilDate,
      });
      if (!vacancy) throw new Error("Terena vacancy receipt is missing");
      const winner = candidates.find(
        (c) => c._id.toHexString() === mandate.certification!.winnerCandidateId
      );
      if (
        !winner ||
        `${winner.isNPP ? "npp" : "player"}:${winner.isNPP ? winner.nppId : winner.characterId}` !==
          mandate.certification.winnerIdentity
      )
        throw new Error("Certified Terena President-elect is unavailable for continuity");
      const holder = winner.isNPP ? { nppId: winner.nppId } : { characterId: winner.characterId };
      const person = winner.isNPP
        ? await nppsCollection(tx).findOne({ _id: winner.nppId }, { projection: { _id: 1 } })
        : await charactersCollection(tx).findOne(
            { _id: winner.characterId },
            { projection: { _id: 1 } }
          );
      if (!person)
        throw new Error("Certified Terena President-elect is unavailable for continuity");
      await suspendTerenaActingDuties(tx, {
        presidentOfficeId: office._id,
        receiptId: vacancy.receiptId,
        holder,
        civilDate,
        turn,
      });
      const claimed = await electionsCollection(tx).updateOne(
        {
          _id: election._id,
          status: "completed",
          "terenaPresidentialMandate.actingAppointment": { $exists: false },
        },
        {
          $set: {
            "terenaPresidentialMandate.actingAppointment": {
              vacancyReceiptId: vacancy.receiptId,
              presidentOfficeId: office._id.toHexString(),
              civilDate,
              turn,
              at: now,
            },
          },
          $inc: { partyPositionRevision: 1 },
        }
      );
      if (claimed.matchedCount !== 1) throw new Error("Terena acting appointment custody changed");
      await seatPresidentialExecutive(tx, {
        election,
        winnerCandidate: winner,
        now,
        turn,
        acting: true,
        preserveCabinet: true,
        preserveMandateCandidacy: true,
        retainedDutiesReceiptId: vacancy.receiptId,
      });
      const seated = await electedOfficialsCollection(tx).findOne({
        _id: office._id,
        ...holder,
        isActing: true,
      });
      if (!seated) throw new Error("Native Terena acting authority did not persist");
      return { certified: certifiedCount, assumed: 0, acting: 1 };
    }
    const winner = candidates.find(
      (c) => c._id.toHexString() === mandate.certification!.winnerCandidateId
    );
    if (!winner)
      throw new Error(
        "Certified Terena President-elect is unavailable; constitutional continuity is required"
      );
    if (
      `${winner.isNPP ? "npp" : "player"}:${winner.isNPP ? winner.nppId : winner.characterId}` !==
      mandate.certification.winnerIdentity
    )
      throw new Error("Certified Terena presidential holder identity changed");
    const claim = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        status: "completed",
        "terenaPresidentialMandate.certification.winnerCandidateId": winner._id.toHexString(),
        "terenaPresidentialMandate.assumedAt": { $exists: false },
      },
      { $inc: { partyPositionRevision: 1 } }
    );
    if (claim.matchedCount !== 1) throw new Error("Terena assumption custody changed");
    await restoreTerenaActingDuties(tx, now);
    await seatPresidentialExecutive(tx, {
      election,
      winnerCandidate: winner,
      now,
      turn,
      preserveCabinet: true,
      countsAsElectedTerm: special ? mandate.special!.countsAsElectedTerm : undefined,
    });
    const official = await electedOfficialsCollection(tx).updateOne(
      {
        countryId: "TER",
        officeType: "president",
        ...(winner.isNPP ? { nppId: winner.nppId } : { characterId: winner.characterId }),
      },
      {
        $set: {
          electionId: election._id,
          electedAt: new Date(`${mandate.assumptionDate}T00:00:00Z`),
          termEnds: new Date(`${terenaPresidentialTermEnd(mandate)}T00:00:00Z`),
        },
        $unset: { terenaPresidentialVacancy: "" },
      }
    );
    if (official.matchedCount !== 1)
      throw new Error("Native Terena presidential seating did not persist");
    const receipt = await electionVoteTalliesCollection(tx).updateOne(
      { _id: tally._id, finalized: true },
      {
        $set: {
          resolvedAtTurn: turn,
          resolvedTotalSeats: 1,
          resolvedSeatHolders: [
            {
              identity: `${winner.isNPP ? "npp" : "player"}:${winner.isNPP ? winner.nppId : winner.characterId}`,
              party: winner.party,
              seats: 1,
              seatSource: "direct",
            },
          ],
          updatedAt: now,
        },
      }
    );
    if (receipt.matchedCount !== 1)
      throw new Error("Terena presidential result receipt lost custody");
    const seated = await electionsCollection(tx).updateOne(
      { _id: election._id, status: "completed" },
      {
        $set: {
          status: "resolved",
          resolving: false,
          "terenaPresidentialMandate.assumedAt": now,
          updatedAt: now,
        },
      }
    );
    if (seated.matchedCount !== 1)
      throw new Error("Terena presidential assumption receipt lost custody");
    return { certified: certifiedCount, assumed: 1 };
  });
}

export async function processTerenaPresidentialPhase(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  return processTerenaPresidentialTransition(dbOverride ?? (await getDb()), now, currentTurn);
}
