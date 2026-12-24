import { ObjectId, type Db, type Document } from "mongodb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { slateCandidatesCollection } from "@/lib/db/repositories/slateCandidates";
import { recruitmentSlatesCollection } from "@/lib/db/repositories/recruitmentSlates";
import { ensureSlate } from "@/lib/db/recruitmentSlateLookup";
import { isPrimaryClosed } from "@/lib/elections/electionDeadlineFilters";
import {
  mustUseTerenaAssemblyLifecycle,
  terenaAssemblyCandidateEligibility,
  terenaAssemblyElectionKind,
} from "@/lib/countries/ter/rules/assemblyElection";
import {
  registerTerenaAssemblyFiling,
  TERENA_ASSEMBLY_DISTRICTS,
} from "@/lib/countries/ter/elections/assemblyFiling";
import { slateAssignmentCapForElection } from "@/lib/slateAssignmentCap";
import { computeSlateAssignmentScore, isNppSlateCompliant } from "@/lib/slateAssignments";
import { finite, toObjectId } from "./npcHostUtils";
import { npcSlateTarget, rankNpcSlateCandidates } from "./npcSlateRules";

export interface NpcAssemblySlateInput {
  now: Date;
  currentTurn: number;
  maxSlates?: number;
  maxFilings?: number;
}

export interface NpcAssemblySlateResult {
  electionsConsidered: number;
  slatesCreated: number;
  candidatesFiled: number;
  skipped: number;
}

function clampLimit(value: number | undefined, fallback: number, max: number): number {
  return Math.max(1, Math.min(Math.floor(finite(value, fallback)), max));
}

function districtFor(id: string) {
  return TERENA_ASSEMBLY_DISTRICTS.find((row) => row.id === id) ?? null;
}

function identityOfOfficial(row: Document): string | null {
  if (row.nppId) return `npp:${String(row.nppId)}`;
  if (row.characterId) return `player:${String(row.characterId)}`;
  return null;
}

/** Let NPC party chairs publish lawful Assembly slates through native filing. */
export async function processNpcAssemblySlates(
  db: Db,
  input: NpcAssemblySlateInput
): Promise<NpcAssemblySlateResult> {
  const result: NpcAssemblySlateResult = {
    electionsConsidered: 0,
    slatesCreated: 0,
    candidatesFiled: 0,
    skipped: 0,
  };
  if (
    !Number.isFinite(input.now.getTime()) ||
    !Number.isSafeInteger(input.currentTurn) ||
    input.currentTurn < 1
  )
    return result;
  const maxSlates = clampLimit(input.maxSlates, 24, 100);
  const maxFilings = clampLimit(input.maxFilings, 36, 200);
  const open = (
    await electionsCollection<Document>(db)
      .find(
        {
          countryId: "TER",
          electionType: { $in: ["terAssembly", "special_terAssembly"] },
          status: { $in: ["upcoming", "active"] },
        },
        {
          projection: {
            _id: 1,
            countryId: 1,
            electionType: 1,
            state: 1,
            status: 1,
            startTurn: 1,
            primaryEndTurn: 1,
            primaryEndTime: 1,
            totalSeats: 1,
          },
        }
      )
      .limit(120)
      .toArray()
  )
    .filter((election) => {
      if (
        !mustUseTerenaAssemblyLifecycle({
          countryId: "TER",
          electionType: String(election.electionType),
        })
      )
        return false;
      if (isPrimaryClosed(election as never, input.currentTurn, input.now)) return false;
      if (typeof election.startTurn === "number" && input.currentTurn < election.startTurn)
        return false;
      const district = districtFor(String(election.state));
      if (!district) return false;
      if (election.electionType === "special_terAssembly") return election.totalSeats === 1;
      return election.totalSeats === district.seats;
    })
    .sort(
      (a, b) =>
        (a.electionType === "special_terAssembly" ? 0 : 1) -
          (b.electionType === "special_terAssembly" ? 0 : 1) ||
        String(a.state).localeCompare(String(b.state)) ||
        String(a._id).localeCompare(String(b._id))
    );
  result.electionsConsidered = open.length;
  if (open.length === 0) return result;

  const liveElectionIds = (
    await electionsCollection<Document>(db)
      .find(
        { countryId: "TER", status: { $in: ["upcoming", "active"] } },
        { projection: { _id: 1 } }
      )
      .limit(400)
      .toArray()
  ).map((row) => row._id as ObjectId);
  const openIds = open.map((row) => row._id as ObjectId);
  const [parties, npps, officials, activeCandidates, slates] = await Promise.all([
    politicalPartiesCollection<Document>(db)
      .find(
        { countryId: "TER", isDefunct: { $ne: true }, chairId: null, chairNppId: { $ne: null } },
        { projection: { _id: 1, sequentialId: 1, chairId: 1, chairNppId: 1, viceChairId: 1 } }
      )
      .limit(300)
      .toArray(),
    nppsCollection<Document>(db)
      .find(
        { countryId: "TER", retiredAt: null },
        {
          projection: {
            _id: 1,
            name: 1,
            party: 1,
            countryId: 1,
            homeState: 1,
            retiredAt: 1,
            personality: 1,
            politicalInfluence: 1,
            favorability: 1,
          },
        }
      )
      .limit(3000)
      .toArray(),
    electedOfficialsCollection<Document>(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            nppId: 1,
            characterId: 1,
            officeType: 1,
            constituencyId: 1,
            seatsHeld: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .limit(3000)
      .toArray(),
    liveElectionIds.length
      ? electionCandidatesCollection<Document>(db)
          .find(
            { electionId: { $in: liveElectionIds }, status: "active" },
            {
              projection: {
                _id: 1,
                electionId: 1,
                nppId: 1,
                characterId: 1,
                party: 1,
                status: 1,
              },
            }
          )
          .limit(5000)
          .toArray()
      : Promise.resolve([]),
    openIds.length
      ? recruitmentSlatesCollection<Document>(db)
          .find(
            { countryId: "TER", electionId: { $in: openIds }, archivedAt: null },
            { projection: { _id: 1, electionId: 1, partyId: 1, createdBy: 1 } }
          )
          .limit(1000)
          .toArray()
      : Promise.resolve([]),
  ]);
  const nppById = new Map(npps.map((row) => [(row._id as ObjectId).toHexString(), row]));
  const partyIds = new Set(parties.map((row) => String(row.sequentialId)));
  const nppsByParty = new Map<string, Document[]>();
  for (const npp of npps) {
    const partyId = String(npp.party ?? "");
    if (!partyIds.has(partyId)) continue;
    const rows = nppsByParty.get(partyId) ?? [];
    rows.push(npp);
    nppsByParty.set(partyId, rows);
  }
  const npcChairByParty = new Map<string, Document>();
  for (const party of parties) {
    if (party.chairId != null || party.viceChairId != null) continue;
    const partyId = String(party.sequentialId);
    const chairId = toObjectId(party.chairNppId);
    const chair = chairId ? nppById.get(chairId.toHexString()) : undefined;
    if (chair && chair.retiredAt == null && String(chair.party) === partyId)
      npcChairByParty.set(partyId, chair);
  }
  if (npcChairByParty.size === 0) return result;

  const officialsByNpp = new Map<string, Document[]>();
  for (const official of officials) {
    if (!official.nppId) continue;
    const key = String(official.nppId);
    const rows = officialsByNpp.get(key) ?? [];
    rows.push(official);
    officialsByNpp.set(key, rows);
  }
  const activeNppIds = new Set<string>();
  for (const row of activeCandidates) if (row.nppId) activeNppIds.add(String(row.nppId));
  const slateByPair = new Map<string, Document>();
  for (const slate of slates)
    slateByPair.set(`${String(slate.partyId)}:${String(slate.electionId)}`, slate);
  const partiesHere = [...npcChairByParty.keys()].sort((a, b) => a.localeCompare(b));
  const candidatesByElection = new Map<string, Document[]>();
  for (const row of activeCandidates) {
    const key = String(row.electionId);
    const rows = candidatesByElection.get(key) ?? [];
    rows.push(row);
    candidatesByElection.set(key, rows);
  }

  const filedCandidates: Document[] = [];
  let stop = false;
  for (const election of open) {
    if (stop) break;
    const district = districtFor(String(election.state));
    if (!district) continue;
    const electionId = election._id as ObjectId;
    const electionKey = electionId.toHexString();
    const kind = terenaAssemblyElectionKind(String(election.electionType)) ?? undefined;
    const provinceIds = new Set(district.province_population_shares.map((row) => row.province_id));
    for (const partyId of partiesHere) {
      if (result.candidatesFiled >= maxFilings || result.slatesCreated >= maxSlates) {
        stop = true;
        break;
      }
      const pairKey = `${partyId}:${electionKey}`;
      const existingSlate = slateByPair.get(pairKey);
      if (existingSlate && existingSlate.createdBy != null) {
        result.skipped += 1;
        continue;
      }
      const usedIdentities = new Set<string>();
      for (const row of candidatesByElection.get(electionKey) ?? []) {
        if (String(row.party) !== partyId) continue;
        if (row.nppId != null) usedIdentities.add(`npp:${String(row.nppId)}`);
        else if (row.characterId != null) usedIdentities.add(`char:${String(row.characterId)}`);
        else usedIdentities.add(`row:${String(row._id)}`);
      }
      const cap = slateAssignmentCapForElection(election as never);
      const desiredTotal = npcSlateTarget({
        electionType: String(election.electionType),
        totalSeats: Math.max(0, finite(election.totalSeats)),
        available: cap,
      });
      const available = Math.max(0, cap - usedIdentities.size);
      const target = Math.min(
        available,
        Math.max(0, desiredTotal - usedIdentities.size),
        Math.max(0, maxFilings - result.candidatesFiled)
      );
      if (target === 0) {
        result.skipped += 1;
        continue;
      }
      const ranked = rankNpcSlateCandidates(
        (nppsByParty.get(partyId) ?? [])
          .filter((npp) => {
            const id = (npp._id as ObjectId).toHexString();
            if (activeNppIds.has(id)) return false;
            if (!isNppSlateCompliant(npp as never)) return false;
            const rows = officialsByNpp.get(id) ?? [];
            const activeDuties = rows
              .filter((row) => finite(row.seatsHeld, 1) > 0)
              .map((row) => String(row.officeType ?? ""));
            const mandate = rows.find(
              (row) => row.officeType === "terAssembly" && finite(row.seatsHeld, 1) > 0
            );
            const suspended = rows.some(
              (row) =>
                finite(row.seatsHeld, 1) > 0 &&
                row.terenaDutySuspension &&
                identityOfOfficial(row) ===
                  String(
                    (row.terenaDutySuspension as { holderIdentity?: unknown }).holderIdentity ?? ""
                  )
            );
            return terenaAssemblyCandidateEligibility({
              activeDuties,
              suspended,
              retired: npp.retiredAt != null,
              heldConstituencyId:
                mandate && typeof mandate.constituencyId === "string"
                  ? mandate.constituencyId
                  : null,
              targetConstituencyId: district.id,
              electionKind: kind,
            }).eligible;
          })
          .map((npp) => {
            const id = (npp._id as ObjectId).toHexString();
            const mandate = (officialsByNpp.get(id) ?? []).find(
              (row) => row.officeType === "terAssembly" && finite(row.seatsHeld, 1) > 0
            );
            const personality = (npp.personality ?? {}) as { ambition?: number };
            return {
              npp,
              id,
              isIncumbentInDistrict: mandate?.constituencyId === district.id,
              homeProvinceInDistrict:
                typeof npp.homeState === "string" && provinceIds.has(npp.homeState),
              politicalInfluence: finite(npp.politicalInfluence),
              favorability: finite(npp.favorability, 50),
              ambition: finite(personality.ambition, 50),
            };
          })
      ).slice(0, target);
      if (ranked.length === 0) {
        result.skipped += 1;
        continue;
      }
      const filed: Array<{ npp: Document; id: string }> = [];
      for (const entry of ranked) {
        if (result.candidatesFiled + filed.length >= maxFilings) break;
        const filing = await registerTerenaAssemblyFiling({
          db,
          electionId,
          actor: { kind: "npp", id: entry.npp._id as ObjectId },
          now: input.now,
        });
        if (!filing.allowed) continue;
        filed.push({ npp: entry.npp, id: entry.id });
        activeNppIds.add(entry.id);
        usedIdentities.add(`npp:${entry.id}`);
      }
      if (filed.length === 0) {
        result.skipped += 1;
        continue;
      }
      const slate =
        existingSlate ??
        (await ensureSlate(db, {
          countryId: "TER",
          partyId,
          election: {
            _id: electionId,
            state: String(election.state),
            electionType: String(election.electionType),
          } as never,
          priority: ranked.some((row) => row.isIncumbentInDistrict) ? "defend" : "high",
          createdBy: null,
          now: input.now,
        }));
      for (const { npp } of filed) {
        filedCandidates.push({
          _id: new ObjectId(),
          slateId: slate._id,
          electionId,
          partyId,
          countryId: "TER",
          candidateType: "npp",
          candidateId: npp._id as ObjectId,
          candidateName: String(npp.name ?? "Candidate"),
          homeState: typeof npp.homeState === "string" ? npp.homeState : "",
          assignedByCharacterId: null,
          assignedByCharacterName: null,
          assignedByRole: "national_chair",
          status: "filed",
          fitScore: computeSlateAssignmentScore(npp as never),
          invitationNote: "Selected by the party chair.",
          refusalReason: null,
          autoFilled: true,
          invitedAt: input.now,
          respondedAt: input.now,
          filedAt: input.now,
          createdAt: input.now,
          updatedAt: input.now,
        });
      }
      slateByPair.set(pairKey, slate);
      if (!existingSlate) result.slatesCreated += 1;
      result.candidatesFiled += filed.length;
    }
  }
  if (filedCandidates.length > 0)
    await slateCandidatesCollection<Document>(db).insertMany(filedCandidates as never);
  return result;
}
