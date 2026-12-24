import { ObjectId, type Db, type Document } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import {
  billSignalFromProvision,
  canonicalPartyPlatform,
  platformStance,
  type PlatformPositions,
} from "@/lib/countries/ter/politics/rules";
import { readTerenaConstitutionalOrder } from "@/lib/countries/ter/constitutionalAmendments";
import { terenaVetoOverrideFraction } from "@/lib/countries/ter/rules/constitutionalLaw";
import { TER_CONFIG } from "@/lib/countries/ter/institutionsFacts";
import { planNpcPresidentialDecision } from "@/lib/countries/ter/rules/npcPoliticalStrategy";
import { executePresidentialBillAction } from "@/lib/presidentialBillAction";
import { designateTerenaPriority } from "@/lib/countries/ter/legislature/priority";
import { finite, toObjectId } from "./npcHostUtils";

export interface NpcPresidentialDecisionInput {
  now: Date;
  currentTurn: number;
  maxBills?: number;
}

export interface NpcPresidentialDecisionResult {
  considered: number;
  signed: number;
  vetoed: number;
  skipped: number;
}

type SignalProvision = Parameters<typeof billSignalFromProvision>[0];
type SignalOption = Parameters<typeof billSignalFromProvision>[1];

/**
 * Bounded NPC presidential decisions on enrolled Terena bills. The seated NPC
 * President signs or vetoes a small number of bills each turn from the
 * governing platform instead of leaving every enrolled bill to the pocket-sign
 * deadline. Human presidents are never touched.
 */
export async function processNpcPresidentialBillDecisions(
  db: Db,
  input: NpcPresidentialDecisionInput
): Promise<NpcPresidentialDecisionResult> {
  const result: NpcPresidentialDecisionResult = {
    considered: 0,
    signed: 0,
    vetoed: 0,
    skipped: 0,
  };
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn)) {
    return result;
  }
  const president = await electedOfficialsCollection<Document>(db).findOne(
    {
      countryId: "TER",
      officeType: "president",
      isNPP: true,
      nppId: { $ne: null },
    },
    {
      projection: {
        _id: 1,
        nppId: 1,
        party: 1,
        characterName: 1,
      },
    }
  );
  const presidentNppId = toObjectId(president?.nppId);
  if (!president || !presidentNppId) return result;

  const npp = await nppsCollection<Document>(db).findOne(
    { _id: presidentNppId },
    {
      projection: {
        _id: 1,
        name: 1,
        retiredAt: 1,
        favorability: 1,
        personality: 1,
      },
    }
  );
  if (!npp || npp.retiredAt != null) {
    result.skipped++;
    return result;
  }

  const partyId = Number(president.party);
  const party = Number.isFinite(partyId)
    ? await politicalPartiesCollection<Document>(db).findOne(
        { countryId: "TER", sequentialId: partyId },
        { projection: { issuePositions: 1, canonicalPartyId: 1 } }
      )
    : null;
  const platform =
    party?.issuePositions && typeof party.issuePositions === "object"
      ? (party.issuePositions as Record<string, number>)
      : party?.canonicalPartyId
        ? canonicalPartyPlatform(String(party.canonicalPartyId))
        : {};

  const maxBills = Math.max(1, Math.min(Math.floor(finite(input.maxBills, 2)), 5));
  const bills = await billsCollection<Document>(db)
    .find(
      { countryId: "TER", status: "enrolled" },
      {
        projection: {
          _id: 1,
          title: 1,
          provisions: 1,
          legislationTypeId: 1,
          votesFor: 1,
          votesAgainst: 1,
          presidentActionDeadlineOnTurn: 1,
        },
      }
    )
    .sort({ presidentActionDeadlineOnTurn: 1, _id: 1 })
    .limit(maxBills)
    .toArray();
  if (bills.length === 0) return result;

  const typeIds = new Set<string>();
  for (const bill of bills) {
    if (typeof bill.legislationTypeId === "string") typeIds.add(bill.legislationTypeId);
    if (Array.isArray(bill.provisions)) {
      for (const provision of bill.provisions as Array<{ legislationTypeId?: unknown }>) {
        if (typeof provision?.legislationTypeId === "string") {
          typeIds.add(provision.legislationTypeId);
        }
      }
    }
  }
  const typeDocs = typeIds.size
    ? await legislationTypesCollection<Document>(db)
        .find({ _id: { $in: [...typeIds] } } as never, {
          projection: { _id: 1, policyOptions: 1 },
        })
        .toArray()
    : [];
  const typeById = new Map(typeDocs.map((row) => [String(row._id), row]));
  const optionsByTypeId: Record<string, SignalOption> = {};
  for (const row of typeDocs) {
    optionsByTypeId[String(row._id)] = row.policyOptions as SignalOption;
  }

  const order = await readTerenaConstitutionalOrder(db).catch(() => null);
  const overrideFraction = order ? terenaVetoOverrideFraction(order) : 2 / 3;
  const totalSeats = TER_CONFIG.legislature.lowerChamber.seats;
  const approval = finite(npp.favorability, 50);
  const personality = (npp.personality ?? {}) as { stubbornness?: number };
  const stubbornness = finite(personality.stubbornness, 50);

  for (const bill of bills) {
    result.considered++;
    const signal = billSignalFromProvision(
      bill.provisions as SignalProvision,
      typeById.get(String(bill.legislationTypeId))?.policyOptions as SignalOption,
      optionsByTypeId
    );
    const plan = planNpcPresidentialDecision({
      billTitle: String(bill.title ?? "this bill"),
      platform,
      signal,
      votesFor: finite(bill.votesFor),
      votesAgainst: finite(bill.votesAgainst),
      totalSeats,
      overrideFraction,
      approval,
      stubbornness,
    });
    const action = await executePresidentialBillAction(
      db,
      bill._id as ObjectId,
      presidentNppId,
      plan.decision,
      plan.vetoMessage,
      "npp"
    );
    if (!action.success) {
      result.skipped++;
      continue;
    }
    if (plan.decision === "sign") result.signed++;
    else result.vetoed++;
  }
  return result;
}

export interface NpcPresidentialPriorityInput {
  now: Date;
  currentTurn: number;
  maxBills?: number;
}

export interface NpcPresidentialPriorityResult {
  considered: number;
  designated: number;
  skipped: number;
}

/**
 * Bounded NPC presidential priority designation before the Speaker schedules
 * pending Assembly business. Uses the same priority command and yearly limit
 * as a human President and never touches a human-held presidency.
 */
export async function processNpcPresidentialPriorities(
  db: Db,
  input: NpcPresidentialPriorityInput
): Promise<NpcPresidentialPriorityResult> {
  const result: NpcPresidentialPriorityResult = { considered: 0, designated: 0, skipped: 0 };
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn)) {
    return result;
  }
  const president = await electedOfficialsCollection<Document>(db).findOne(
    {
      countryId: "TER",
      officeType: "president",
      isNPP: true,
      nppId: { $ne: null },
    },
    { projection: { nppId: 1, party: 1 } }
  );
  const presidentNppId = toObjectId(president?.nppId);
  if (!president || !presidentNppId) return result;
  const npp = await nppsCollection<Document>(db).findOne(
    { _id: presidentNppId },
    { projection: { retiredAt: 1 } }
  );
  if (!npp || npp.retiredAt != null) return result;

  const maxBills = Math.max(1, Math.min(Math.floor(finite(input.maxBills, 1)), 3));
  const [party, bills] = await Promise.all([
    politicalPartiesCollection<Document>(db).findOne(
      { countryId: "TER", sequentialId: Number(president.party) },
      { projection: { issuePositions: 1, canonicalPartyId: 1 } }
    ),
    billsCollection<Document>(db)
      .find(
        {
          countryId: "TER",
          status: "proposed",
          floorLeadershipGate: true,
          originChamber: "terAssembly",
          currentChamber: "terAssembly",
          terenaPriority: { $exists: false },
        },
        { projection: { _id: 1, proposedAt: 1, provisions: 1, legislationTypeId: 1 } }
      )
      .sort({ proposedAt: 1, _id: 1 })
      .limit(maxBills)
      .toArray(),
  ]);
  if (bills.length === 0) return result;
  const platform: PlatformPositions =
    party?.issuePositions && typeof party.issuePositions === "object"
      ? (party.issuePositions as PlatformPositions)
      : party?.canonicalPartyId
        ? canonicalPartyPlatform(String(party.canonicalPartyId))
        : {};

  const typeIds = new Set<string>();
  for (const bill of bills) {
    if (typeof bill.legislationTypeId === "string") typeIds.add(bill.legislationTypeId);
    for (const provision of (bill.provisions ?? []) as Array<{ legislationTypeId?: unknown }>) {
      if (typeof provision?.legislationTypeId === "string") {
        typeIds.add(provision.legislationTypeId);
      }
    }
  }
  const typeDocs = typeIds.size
    ? await legislationTypesCollection<Document>(db)
        .find({ _id: { $in: [...typeIds] } } as never, {
          projection: { _id: 1, policyOptions: 1 },
        })
        .toArray()
    : [];
  const typeById = new Map(typeDocs.map((row) => [String(row._id), row]));
  const optionsByTypeId: Record<string, SignalOption> = {};
  for (const row of typeDocs) {
    optionsByTypeId[String(row._id)] = row.policyOptions as SignalOption;
  }

  const ranked = bills
    .map((bill) => {
      result.considered++;
      const signal = billSignalFromProvision(
        bill.provisions as SignalProvision,
        typeById.get(String(bill.legislationTypeId))?.policyOptions as SignalOption,
        optionsByTypeId
      );
      const alignment = signal ? platformStance(platform, signal).alignment : 0;
      return { bill, alignment };
    })
    .filter((row) => row.alignment > 0.12)
    .sort(
      (a, b) => b.alignment - a.alignment || String(a.bill._id).localeCompare(String(b.bill._id))
    );
  const chosen = ranked[0];
  if (!chosen) {
    result.skipped++;
    return result;
  }
  const outcome = await designateTerenaPriority(db, {
    billId: chosen.bill._id as ObjectId,
    actorId: presidentNppId,
    actorKind: "npp",
    now: input.now,
  });
  if (outcome.status === 200) result.designated++;
  else result.skipped++;
  return result;
}
