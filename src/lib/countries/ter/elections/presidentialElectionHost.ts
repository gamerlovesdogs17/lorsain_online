import { ObjectId, type Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { MS_PER_TURN } from "@/lib/constants/turnTime";
import { getSeatIdFromElection } from "@/lib/seats/seatId";
import { partyChairAuthority } from "@/lib/parties/rules/chairAuthority";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import canonicalParties from "../data/terena_parties.json";
import geography from "../data/terena_geography.json";
import { buildTerenaPresidentialMandate, terenaCivilDateTurn } from "../rules/presidentialElection";
import { terenaHasPriorPublicService } from "../rules/constitutionalLaw";
import {
  terenaNextRegularPresidentialPoll,
  terenaPresidentialElectionTimeline,
} from "../rules/electionCalendar";
import {
  TERENA_AUTOMATIC_CONTEST_PARTIES,
  type TerenaAutomaticContestParty,
  orderTerenaCurrentPresidentialCandidates,
  rankTerenaNominationPreferences,
  selectTerenaNpcNominationVoters,
  selectTerenaProvincialAuthorities,
  terenaAutomaticNominationFeasible,
  terenaCaucusEndorsementThreshold,
} from "../rules/automaticNomination";
import {
  terenaNominationAuthorizationCovers,
  terenaNominationDelegateRollNeedsReplacement,
  type TerenaNominationAuthorization,
} from "../rules/nominationAuthorization";
import {
  authorizeTerenaNominationContest,
  appointTerenaNominationDelegates,
} from "./nominationAuthorization";
import { registerTerenaPresidentialFiling } from "./presidentialFiling";
import { repairTerenaUnboundAssemblyNpcCandidates } from "./assemblyFiling";
import { recordTerenaNominationSupport } from "./nominationSupport";
import { registerTerenaCivicSupporter } from "./nominationSupporter";
import {
  castTerenaNominationBallot,
  certifyTerenaNomination,
  freezeTerenaNominationRoll,
} from "./nominationRolls";

const HOST_OPTIONS = (turn: number) => ({ turn, allowProcessing: true }) as const;

async function loadHostSnapshot(tx: Db) {
  const [state, election, parties, candidates, npps, characters, officials, organizations] =
    await Promise.all([
      gameStateCollection(tx).findOne({ _id: "current" }),
      electionsCollection(tx).findOne(
        {
          countryId: "TER",
          electionType: { $in: ["president", "special_president"] },
          status: { $in: ["upcoming", "active"] },
        },
        { sort: { endTurn: 1 } }
      ),
      politicalPartiesCollection(tx)
        .find(
          { countryId: "TER", regimeStatus: { $ne: "banned" } },
          {
            projection: {
              name: 1,
              sequentialId: 1,
              chairId: 1,
              chairNppId: 1,
              viceChairId: 1,
            },
          }
        )
        .toArray(),
      electionCandidatesCollection(tx)
        .find(
          { countryId: "TER", status: "active" },
          {
            projection: {
              electionId: 1,
              nppId: 1,
              characterId: 1,
              isNPP: 1,
              characterName: 1,
              party: 1,
              terenaNomination: 1,
            },
          }
        )
        .toArray(),
      nppsCollection(tx)
        .find(
          { countryId: "TER", retiredAt: null },
          {
            projection: {
              name: 1,
              party: 1,
              homeState: 1,
              currentOffice: 1,
              executiveTermsServed: 1,
              terenaPresidentialFacts: 1,
              terenaBackground: 1,
              sequentialId: 1,
              favorability: 1,
              politicalInfluence: 1,
              "policies.economic": 1,
              "policies.social": 1,
            },
          }
        )
        .toArray(),
      charactersCollection(tx)
        .find(
          { countryId: "TER" },
          {
            projection: {
              name: 1,
              party: 1,
              homeState: 1,
              "policies.economic": 1,
              "policies.social": 1,
              favorability: 1,
            },
          }
        )
        .toArray(),
      electedOfficialsCollection(tx)
        .find(
          { countryId: "TER", officeType: "terAssembly" },
          { projection: { party: 1, isNPP: 1, nppId: 1, characterId: 1 } }
        )
        .toArray(),
      statePartyOrgCollection(tx)
        .find(
          { countryId: "TER" },
          { projection: { stateId: 1, partyId: 1, chairId: 1, viceChairId: 1, registration: 1 } }
        )
        .toArray(),
    ]);
  return { state, election, parties, candidates, npps, characters, officials, organizations };
}

export async function ensureTerenaPresidentialElection(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  const db = dbOverride ?? (await getDb());
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid presidential scheduling timestamp");
  return withSessionDb(db, async (tx) => {
    const state = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { preset: 1, startingYear: 1, currentTurn: 1, isProcessing: 1 } }
    );
    if (state?.preset !== "2028-default") return { scheduled: 0 };
    if (state.startingYear !== 2028)
      throw new Error("Terena presidential election calendar has no opening anchor");
    const turn = currentTurn ?? state.currentTurn;
    const elections = await electionsCollection(tx)
      .find(
        { countryId: "TER", electionType: "president" },
        { projection: { status: 1, cycle: 1, endTurn: 1, terenaPresidentialMandate: 1 } }
      )
      .toArray();
    if (elections.some((row) => ["upcoming", "active"].includes(row.status)))
      return { scheduled: 0 };
    const pending = elections.find((row) => row.status === "completed");
    if (pending) return { scheduled: 0 };
    const latest = [...elections].sort((a, b) => (b.endTurn ?? 0) - (a.endTurn ?? 0))[0];
    const pollDate = terenaNextRegularPresidentialPoll({
      startingYear: state.startingYear,
      afterPollDate: latest?.terenaPresidentialMandate?.pollDate,
    });
    const timeline = terenaPresidentialElectionTimeline({
      startingYear: state.startingYear,
      pollDate,
    });
    if (turn > timeline.endTurn)
      throw new Error("Native Terena presidential election schedule was missed");
    if (elections.some((row) => row.cycle === timeline.cycle)) return { scheduled: 0 };
    const status = turn >= timeline.startTurn ? "active" : "upcoming";
    const atTurn = (value: number) => new Date(now.getTime() + (value - turn) * MS_PER_TURN);
    const inserted = await electionsCollection(tx).findOneAndUpdate(
      { countryId: "TER", electionType: "president", cycle: timeline.cycle },
      {
        $setOnInsert: {
          _id: new ObjectId(),
          countryId: "TER",
          electionType: "president",
          state: "TER",
          seatId: getSeatIdFromElection({
            countryId: "TER",
            electionType: "president",
            state: "TER",
          }),
          cycle: timeline.cycle,
          electionYear: Number(timeline.pollDate.slice(0, 4)),
          totalSeats: 1,
          status,
          startTurn: timeline.startTurn,
          primaryEndTurn: timeline.primaryEndTurn,
          endTurn: timeline.endTurn,
          startTime: atTurn(timeline.startTurn),
          primaryEndTime: atTurn(timeline.primaryEndTurn),
          endTime: atTurn(timeline.endTurn),
          durationHours: (timeline.endTurn - timeline.startTurn) * 24,
          primaryDurationHours: (timeline.primaryEndTurn - timeline.startTurn) * 24,
          terenaPresidentialMandate: buildTerenaPresidentialMandate(timeline.pollDate),
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: "before" }
    );
    return { scheduled: inserted ? 0 : 1, cycle: timeline.cycle };
  });
}

async function fileTerenaNpcCandidates(db: Db, now: Date, turn: number) {
  assertTerenaConstitutionalTarget(db);
  const snapshot = await withSessionDb(db, loadHostSnapshot);
  const { state, election, parties, candidates, npps, officials, organizations } = snapshot;
  if (state?.preset !== "2028-default" || state.startingYear !== 2028 || !election) return 0;
  if (election.terenaPresidentialMandate?.certification) return 0;
  const nppIdentity = (id: ObjectId) => `npp:${id.toHexString()}`;
  const nppsByIdentity = new Map(npps.map((row) => [nppIdentity(row._id), row] as const));
  const provinceIds = geography.provinces.map((row) => row.id);
  const caucusIdentities = officials
    .filter((row) => row.isNPP && row.nppId)
    .map((row) => `npp:${row.nppId}`);
  const memberIdentities = (party: (typeof parties)[number]) =>
    npps
      .filter((row) => row.party === String(party.sequentialId))
      .map((row) => nppIdentity(row._id));
  const provincialAuthorities = (party: (typeof parties)[number], members: readonly string[]) =>
    selectTerenaProvincialAuthorities({
      organizations: organizations
        .filter((row) => row.partyId === String(party.sequentialId))
        .map((row) => ({
          provinceId: row.stateId,
          chairIdentity: row.chairId ? nppIdentity(row.chairId) : null,
          viceChairIdentity: row.viceChairId ? nppIdentity(row.viceChairId) : null,
        })),
      eligibleMemberIdentities: members,
      provinceIds,
    });
  let applied = 0;
  for (const canonicalId of TERENA_AUTOMATIC_CONTEST_PARTIES) {
    const canonical = canonicalParties.parties.find((row) => row.id === canonicalId);
    const party = parties.find((row) => row.name === canonical?.name);
    if (!party) continue;
    const chair = partyChairAuthority({
      chairId: party.chairId?.toHexString() ?? null,
      chairNppId: party.chairNppId?.toHexString(),
      viceChairId: party.viceChairId?.toHexString() ?? null,
    });
    if (!chair || chair.kind !== "npp") continue;
    const chairPerson = nppsByIdentity.get(nppIdentity(new ObjectId(chair.id)));
    if (!chairPerson || chairPerson.party !== String(party.sequentialId)) continue;
    const key = party._id.toHexString();
    const rawAuthorization = election.terenaNominationAuthorizations?.[key];
    let authorization = terenaNominationAuthorizationCovers(rawAuthorization, {
      electionId: election._id.toHexString(),
      nativePartyId: key,
      canonicalPartyId: canonicalId,
    })
      ? rawAuthorization
      : undefined;
    const existing = authorization
      ? candidates.find(
          (row) =>
            row.electionId.equals(election._id) &&
            row.party === String(party.sequentialId) &&
            row.terenaNomination?.canonicalPartyId === canonicalId &&
            row.terenaNomination.authorityReceiptId === authorization!.receiptId
        )
      : undefined;
    if (existing) continue;
    const members = memberIdentities(party);
    const authorities = provincialAuthorities(party, members);
    const partyMembers = npps.filter((row) => row.party === String(party.sequentialId));
    const unionDelegateIdentities = partyMembers
      .filter((row) => row.terenaBackground === "unions")
      .map((row) => nppIdentity(row._id));
    const presidentialCandidates = orderTerenaCurrentPresidentialCandidates(
      partyMembers
        .filter((row) => row.terenaPresidentialFacts)
        .map((person) => ({
          identity: nppIdentity(person._id),
          person,
          hasPublicService: terenaHasPriorPublicService(person),
        }))
    );
    for (const { identity: candidateIdentity, person } of presidentialCandidates) {
      if (
        !terenaAutomaticNominationFeasible({
          canonicalPartyId: canonicalId,
          activeMemberIdentities: members,
          unionDelegateIdentities,
          caucusIdentities,
          provincialAuthorities: authorities,
          candidateIdentity,
        })
      )
        continue;
      if (!authorization) {
        const result = await authorizeTerenaNominationContest(
          db,
          {
            electionId: election._id,
            partyId: party._id,
            receiptId: new ObjectId(),
            actor: { kind: "npp", id: new ObjectId(chair.id) },
          },
          now,
          HOST_OPTIONS(turn)
        );
        authorization = result.authorization;
        applied++;
      }
      const filing = await registerTerenaPresidentialFiling({
        db,
        electionId: election._id,
        actor: { kind: "npp", id: person._id },
        now,
        options: HOST_OPTIONS(turn),
      });
      if (filing.allowed) {
        applied++;
        break;
      }
    }
  }
  return applied;
}

async function ensureTerenaNpcDelegates(
  db: Db,
  snapshot: Awaited<ReturnType<typeof loadHostSnapshot>>,
  input: {
    election: NonNullable<typeof snapshot.election>;
    party: (typeof snapshot.parties)[number];
    canonicalId: TerenaAutomaticContestParty;
    chairId: ObjectId;
    authorization: TerenaNominationAuthorization;
    now: Date;
    turn: number;
  }
): Promise<number> {
  if (!["PARTY_LAB", "PARTY_GRN", "PARTY_RL"].includes(input.canonicalId)) return 0;
  const nppIdentity = (id: ObjectId) => `npp:${id.toHexString()}`;
  const partySeq = String(input.party.sequentialId);
  const members = snapshot.npps.filter((row) => row.party === partySeq);
  const activeMemberIdentities = members.map((row) => nppIdentity(row._id));
  const unionBackgroundIdentities = members
    .filter((row) => row.terenaBackground === "unions")
    .map((row) => nppIdentity(row._id));
  let delegateIdentities: string[];
  if (input.canonicalId === "PARTY_LAB") delegateIdentities = unionBackgroundIdentities;
  else if (input.canonicalId === "PARTY_GRN") delegateIdentities = activeMemberIdentities;
  else {
    const provinceIds = geography.provinces.map((row) => row.id);
    const active = new Set(activeMemberIdentities);
    delegateIdentities = [
      ...new Set(
        selectTerenaProvincialAuthorities({
          organizations: snapshot.organizations
            .filter((row) => row.partyId === partySeq)
            .map((row) => ({
              provinceId: row.stateId,
              chairIdentity: row.chairId ? nppIdentity(row.chairId) : null,
              viceChairIdentity: row.viceChairId ? nppIdentity(row.viceChairId) : null,
            })),
          eligibleMemberIdentities: activeMemberIdentities,
          provinceIds,
        })
          .map((row) => row.identity)
          .filter((identity) => active.has(identity))
      ),
    ];
  }
  const current = terenaNominationDelegateRollNeedsReplacement({
    roll: input.authorization.delegateRoll,
    activeMemberIdentities,
    unionBackgroundIdentities,
  });
  if (!current.needsReplacement || delegateIdentities.length === 0) return 0;
  await appointTerenaNominationDelegates(
    db,
    {
      electionId: input.election._id,
      partyId: input.party._id,
      receiptId: new ObjectId(),
      actor: { kind: "npp", id: input.chairId },
      delegates: delegateIdentities.map((identity) => ({
        kind: "npp" as const,
        id: new ObjectId(identity.slice("npp:".length)),
      })),
    },
    input.now,
    HOST_OPTIONS(input.turn)
  );
  return 1;
}

async function prepareTerenaNpcNominationSupport(db: Db, now: Date, turn: number) {
  assertTerenaConstitutionalTarget(db);
  const snapshot = await withSessionDb(db, loadHostSnapshot);
  const { state, election, parties, candidates, npps, officials, organizations } = snapshot;
  if (state?.preset !== "2028-default" || state.startingYear !== 2028 || !election) return 0;
  const nppIdentity = (id: ObjectId) => `npp:${id.toHexString()}`;
  const nppsByIdentity = new Map(npps.map((row) => [nppIdentity(row._id), row] as const));
  const provinceIds = geography.provinces.map((row) => row.id);
  let applied = 0;
  for (const canonicalId of TERENA_AUTOMATIC_CONTEST_PARTIES) {
    const canonical = canonicalParties.parties.find((row) => row.id === canonicalId);
    const party = parties.find((row) => row.name === canonical?.name);
    if (!party) continue;
    const key = party._id.toHexString();
    const authorization = election.terenaNominationAuthorizations?.[key];
    if (
      !terenaNominationAuthorizationCovers(authorization, {
        electionId: election._id.toHexString(),
        nativePartyId: key,
        canonicalPartyId: canonicalId,
      })
    )
      continue;
    const candidate = candidates.find(
      (row) =>
        row.electionId.equals(election._id) &&
        row.party === String(party.sequentialId) &&
        row.terenaNomination?.canonicalPartyId === canonicalId &&
        row.terenaNomination.authorityReceiptId === authorization!.receiptId
    );
    if (!candidate) continue;
    const candidateIdentity = candidate.isNPP
      ? `npp:${candidate.nppId}`
      : `player:${candidate.characterId}`;
    const chair = partyChairAuthority({
      chairId: party.chairId?.toHexString() ?? null,
      chairNppId: party.chairNppId?.toHexString(),
      viceChairId: party.viceChairId?.toHexString() ?? null,
    });
    if (!chair || chair.kind !== "npp") continue;
    const chairId = new ObjectId(chair.id);
    const members = npps
      .filter((row) => row.party === String(party.sequentialId))
      .map((row) => ({ identity: nppIdentity(row._id), person: row }))
      .sort((a, b) => a.identity.localeCompare(b.identity));
    if (!members.length) continue;
    const authorities = selectTerenaProvincialAuthorities({
      organizations: organizations
        .filter((row) => row.partyId === String(party.sequentialId))
        .map((row) => ({
          provinceId: row.stateId,
          chairIdentity: row.chairId ? nppIdentity(row.chairId) : null,
          viceChairIdentity: row.viceChairId ? nppIdentity(row.viceChairId) : null,
        })),
      eligibleMemberIdentities: members.map((row) => row.identity),
      provinceIds,
    });
    applied += await ensureTerenaNpcDelegates(db, snapshot, {
      election,
      party,
      canonicalId,
      chairId,
      authorization: authorization!,
      now,
      turn,
    });
    const existingSupport = Object.values(candidate.terenaNomination?.support ?? {});
    const activeMemberIdentities = new Set(members.map((row) => row.identity));
    if (canonicalId === "PARTY_NU") {
      const memberIds = new Set(members.map((row) => row.person._id.toHexString()));
      const caucus = officials
        .filter(
          (row) =>
            row.party === String(party.sequentialId) &&
            row.isNPP &&
            row.nppId &&
            memberIds.has(row.nppId.toHexString())
        )
        .map((row) => `npp:${row.nppId}`)
        .sort();
      const threshold = terenaCaucusEndorsementThreshold(caucus.length);
      const selected = caucus
        .filter((identity) => identity !== candidateIdentity)
        .slice(0, threshold);
      for (const identity of selected) {
        if (existingSupport.some((row) => row.kind === "caucus" && row.identity === identity))
          continue;
        const [kind, id] = identity.split(":");
        await recordTerenaNominationSupport({
          db,
          candidateId: candidate._id,
          actor: { kind: kind as "npp", id: new ObjectId(id) },
          receiptId: new ObjectId(),
          kind: "caucus",
          now,
          options: HOST_OPTIONS(turn),
        });
        applied++;
      }
    } else if (canonicalId === "PARTY_RL" || canonicalId === "PARTY_PM") {
      for (const authority of authorities) {
        if (authority.identity === candidateIdentity) continue;
        if (
          existingSupport.some(
            (row) =>
              row.kind === "provincial" &&
              (row.identity === authority.identity || row.provinceId === authority.provinceId)
          )
        )
          continue;
        const supporter = nppsByIdentity.get(authority.identity);
        if (!supporter || supporter.party !== String(party.sequentialId)) continue;
        await recordTerenaNominationSupport({
          db,
          candidateId: candidate._id,
          actor: { kind: "npp", id: new ObjectId(authority.identity.slice("npp:".length)) },
          receiptId: new ObjectId(),
          kind: "provincial",
          provinceId: authority.provinceId,
          now,
          options: HOST_OPTIONS(turn),
        });
        applied++;
      }
    } else if (canonicalId === "PARTY_CR") {
      const registrations = Object.values(candidate.terenaNomination?.supporterRegistrations ?? {});
      const activeRegistrations = registrations.filter((registration) => {
        const member = members.find((row) => row.identity === registration.identity);
        return (
          !!member &&
          registration.identity !== candidateIdentity &&
          provinceIds.includes(registration.provinceId) &&
          member.person.homeState === registration.provinceId
        );
      });
      if (!activeRegistrations.length) {
        const chairPerson = nppsByIdentity.get(nppIdentity(chairId));
        const activeChair =
          chairPerson &&
          chairPerson.party === String(party.sequentialId) &&
          chairId.toHexString() !== candidate.nppId?.toHexString() &&
          provinceIds.includes(chairPerson.homeState ?? "")
            ? chairPerson
            : undefined;
        const supporter =
          activeChair ??
          members.find(
            (row) =>
              row.identity !== candidateIdentity && provinceIds.includes(row.person.homeState ?? "")
          )?.person;
        if (supporter && provinceIds.includes(supporter.homeState ?? "")) {
          await registerTerenaCivicSupporter({
            db,
            candidateId: candidate._id,
            actor: { kind: "npp", id: supporter._id },
            receiptId: new ObjectId(),
            now,
            options: HOST_OPTIONS(turn),
          });
          applied++;
        }
      }
    } else {
      const hasActiveMemberSupport = existingSupport.some(
        (row) =>
          row.kind === "member" &&
          row.identity !== candidateIdentity &&
          activeMemberIdentities.has(row.identity)
      );
      if (!hasActiveMemberSupport) {
        const chairPerson = nppsByIdentity.get(nppIdentity(chairId));
        const activeChair =
          chairPerson &&
          chairPerson.party === String(party.sequentialId) &&
          chairId.toHexString() !== candidate.nppId?.toHexString()
            ? chairPerson
            : undefined;
        const supporter =
          activeChair ?? members.find((row) => row.identity !== candidateIdentity)?.person;
        if (supporter && supporter.party === String(party.sequentialId)) {
          await recordTerenaNominationSupport({
            db,
            candidateId: candidate._id,
            actor: { kind: "npp", id: supporter._id },
            receiptId: new ObjectId(),
            kind: "member",
            now,
            options: HOST_OPTIONS(turn),
          });
          applied++;
        }
      }
    }
  }
  return applied;
}

async function certifyTerenaNpcNominations(db: Db, now: Date, turn: number) {
  assertTerenaConstitutionalTarget(db);
  const snapshot = await withSessionDb(db, loadHostSnapshot);
  const { state, election, parties, candidates } = snapshot;
  if (state?.preset !== "2028-default" || state.startingYear !== 2028 || !election) return 0;
  let applied = 0;
  for (const canonicalId of TERENA_AUTOMATIC_CONTEST_PARTIES) {
    const canonical = canonicalParties.parties.find((row) => row.id === canonicalId);
    const party = parties.find((row) => row.name === canonical?.name);
    if (!party) continue;
    const key = party._id.toHexString();
    const authorization = election.terenaNominationAuthorizations?.[key];
    if (
      !terenaNominationAuthorizationCovers(authorization, {
        electionId: election._id.toHexString(),
        nativePartyId: key,
        canonicalPartyId: canonicalId,
      })
    )
      continue;
    if (authorization!.certification) continue;
    const candidate = candidates.find(
      (row) =>
        row.electionId.equals(election._id) &&
        row.party === String(party.sequentialId) &&
        row.terenaNomination?.canonicalPartyId === canonicalId &&
        row.terenaNomination.authorityReceiptId === authorization!.receiptId
    );
    if (!candidate) continue;
    const chair = partyChairAuthority({
      chairId: party.chairId?.toHexString() ?? null,
      chairNppId: party.chairNppId?.toHexString(),
      viceChairId: party.viceChairId?.toHexString() ?? null,
    });
    if (chair?.kind === "npp") {
      applied += await ensureTerenaNpcDelegates(db, snapshot, {
        election,
        party,
        canonicalId,
        chairId: new ObjectId(chair.id),
        authorization: authorization!,
        now,
        turn,
      });
    }
    let roll = authorization!.frozenRoll;
    if (!roll) {
      const frozen = await freezeTerenaNominationRoll({
        db,
        electionId: election._id,
        partyId: party._id,
        receiptId: new ObjectId(),
        now,
        options: HOST_OPTIONS(turn),
      });
      roll = frozen.frozenRoll;
      applied++;
    }
    const existingBallots = authorization!.ballots ?? {};
    const nppByIdentity = new Map<string, (typeof snapshot.npps)[number]>(
      snapshot.npps.map((row) => [`npp:${row._id}`, row])
    );
    const playerByIdentity = new Map<string, (typeof snapshot.characters)[number]>(
      snapshot.characters.map((row) => [`player:${row._id}`, row])
    );
    const profile = (identity: string) => {
      const person = (nppByIdentity.get(identity) ?? playerByIdentity.get(identity)) as
        | {
            policies?: { economic?: number; social?: number };
            favorability?: number;
          }
        | undefined;
      return {
        identity,
        economic: person?.policies?.economic ?? null,
        social: person?.policies?.social ?? null,
        favorability: person?.favorability ?? null,
      };
    };
    const candidateProfiles = roll.candidates.map(profile);
    let cast = 0;
    for (const voter of selectTerenaNpcNominationVoters(roll.voters)) {
      if (existingBallots[voter.identity]) continue;
      const preferences = rankTerenaNominationPreferences({
        candidates: candidateProfiles,
        voter: profile(voter.identity),
      });
      await castTerenaNominationBallot({
        db,
        electionId: election._id,
        partyId: party._id,
        actor: { kind: "npp", id: new ObjectId(voter.identity.slice("npp:".length)) },
        receiptId: new ObjectId(),
        preferences,
        now,
        options: HOST_OPTIONS(turn),
      });
      cast++;
    }
    if (cast > 0) applied++;
    await certifyTerenaNomination({
      db,
      electionId: election._id,
      partyId: party._id,
      receiptId: new ObjectId(),
      now,
      options: HOST_OPTIONS(turn),
    });
    applied++;
  }
  return applied;
}

/** Automatic NPC decisions use the ordinary native nomination commands and never bypass their custody. */
export async function processTerenaNpcNominationHost(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  const db = dbOverride ?? (await getDb());
  assertTerenaConstitutionalTarget(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid nomination host timestamp");
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { preset: 1, startingYear: 1 } }
  );
  if (state?.preset !== "2028-default" || state.startingYear !== 2028)
    return { filingActions: 0, supportActions: 0, certificationActions: 0 };
  const turn = currentTurn ?? 0;
  if (turn < 1) return { filingActions: 0, supportActions: 0, certificationActions: 0 };
  await repairTerenaUnboundAssemblyNpcCandidates(db);
  const liveElections = await electionsCollection(db)
    .find(
      {
        countryId: "TER",
        electionType: { $in: ["president", "special_president"] },
        status: { $in: ["upcoming", "active"] },
      },
      {
        projection: {
          status: 1,
          startTurn: 1,
          primaryEndTurn: 1,
          terenaPresidentialMandate: 1,
        },
      }
    )
    .toArray();
  const election = liveElections
    .filter((row) => row.terenaPresidentialMandate && !row.terenaPresidentialMandate.certification)
    .sort(
      (a, b) =>
        (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) ||
        (b.startTurn ?? 0) - (a.startTurn ?? 0)
    )[0];
  if (!election?.terenaPresidentialMandate)
    return { filingActions: 0, supportActions: 0, certificationActions: 0 };
  const startTurn = election.startTurn ?? 1;
  const primaryEndTurn = election.primaryEndTurn;
  const pollTurn = terenaCivilDateTurn(
    election.terenaPresidentialMandate.pollDate,
    state.startingYear
  );
  if (!Number.isSafeInteger(primaryEndTurn) || turn < startTurn)
    return { filingActions: 0, supportActions: 0, certificationActions: 0 };
  if (turn < primaryEndTurn!) {
    const filingActions =
      (await fileTerenaNpcCandidates(db, now, turn)) +
      (await prepareTerenaNpcNominationSupport(db, now, turn));
    return { filingActions, supportActions: 0, certificationActions: 0 };
  }
  // Support was last refreshed on the filing-closed turn before
  // primaryEndTurn, so any supporter who retired mid-window has already been
  // replaced from current NPP membership before rolls freeze here.
  if (turn < pollTurn) {
    const certificationActions = await certifyTerenaNpcNominations(db, now, turn);
    return { filingActions: 0, supportActions: 0, certificationActions };
  }
  return { filingActions: 0, supportActions: 0, certificationActions: 0 };
}

export async function processTerenaNpcNominationPhase(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  return processTerenaNpcNominationHost(now, currentTurn ?? 0, dbOverride);
}
