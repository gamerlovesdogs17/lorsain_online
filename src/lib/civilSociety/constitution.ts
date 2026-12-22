import type { Db } from "mongodb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import {
  emptyTerenaConstitutionalState,
  terenaConstitutionalOrder,
} from "@/lib/countries/ter/rules/constitutionalAmendments";
import type { ConstitutionalOrderState } from "@/lib/countries/ter/rules/constitutionalOrder";
import { clamp } from "./rules";
import {
  terenaCivilSocietyRule,
  terenaPressRule,
  type TerenaCivilSocietyRule,
  type TerenaPressRule,
} from "@/lib/countries/ter/rules/civilSocietyConstitution";

export async function readCivilSocietyConstitutionalOrder(
  db: Db
): Promise<ConstitutionalOrderState> {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaConstitutional: 1 } }
  );
  return terenaConstitutionalOrder(row?.terenaConstitutional ?? emptyTerenaConstitutionalState());
}

/** Governing economic lean is the average Assembly seat-weighted party position. */
export async function governingEconomicLean(db: Db): Promise<number> {
  const [parties, officials] = await Promise.all([
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, economicPosition: 1 } })
      .toArray(),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: "terAssembly" },
        { projection: { party: 1, seatsHeld: 1 } }
      )
      .toArray(),
  ]);
  const leanByParty = new Map(
    parties.map((party) => [String(party.sequentialId), Number(party.economicPosition ?? 0)])
  );
  let weighted = 0;
  let total = 0;
  for (const official of officials) {
    const seats = Math.max(0, official.seatsHeld ?? 0);
    if (seats <= 0) continue;
    const lean = leanByParty.get(String(official.party)) ?? 0;
    weighted += lean * seats;
    total += seats;
  }
  if (total === 0) return 0;
  return weighted / total / 2;
}

export interface CivilSocietyConstitutionContext {
  order: ConstitutionalOrderState;
  civilRule: TerenaCivilSocietyRule;
  pressRule: TerenaPressRule;
  governingLean: number;
}

const SEQUENTIAL_PARTY_IDS: Record<number, string> = {
  1: "PARTY_LAB",
  2: "PARTY_NU",
  3: "PARTY_CR",
  4: "PARTY_GRN",
  5: "PARTY_RL",
  6: "PARTY_PM",
};

export async function organizationAlignmentWithGovernment(
  db: Db,
  org: { leanPartyIds: string[] },
  governingLean: number
): Promise<number> {
  if (org.leanPartyIds.length === 0) return 0;
  const parties = await politicalPartiesCollection(db)
    .find({ countryId: "TER" }, { projection: { sequentialId: 1, economicPosition: 1 } })
    .toArray();
  const leanByCanonical = new Map<string, number>();
  for (const party of parties) {
    const canonical = SEQUENTIAL_PARTY_IDS[Number(party.sequentialId ?? 0)];
    if (canonical) {
      leanByCanonical.set(canonical, clamp(Number(party.economicPosition ?? 0) / 2, -1, 1));
    }
  }
  const average =
    org.leanPartyIds.reduce((sum, partyId) => sum + (leanByCanonical.get(partyId) ?? 0), 0) /
    org.leanPartyIds.length;
  return average - governingLean;
}

export async function loadCivilSocietyConstitution(
  db: Db
): Promise<CivilSocietyConstitutionContext> {
  const [order, governingLean] = await Promise.all([
    readCivilSocietyConstitutionalOrder(db),
    governingEconomicLean(db),
  ]);
  return {
    order,
    civilRule: terenaCivilSocietyRule(order),
    pressRule: terenaPressRule(order, governingLean),
    governingLean,
  };
}
