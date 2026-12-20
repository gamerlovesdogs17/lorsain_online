/**
 * Read-only Terena legislative recommendations for a bill. Recommendations
 * influence NPP voting through billVoting.ts; they never bind player votes.
 */
import type { Db } from "mongodb";
import type { Bill } from "@/lib/db/types/legislation";
import type { LegislationType } from "@/lib/db/types/legislation";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import canonParties from "../data/terena_parties.json";
import {
  billSignalFromProvision,
  canonicalPartyPlatform,
  CANON_ISSUES,
  platformStance,
  type BillSignal,
  type PlatformPositions,
  type PlatformStance,
} from "./rules";

export interface BillRecommendationRow {
  kind: "party" | "faction";
  id: string;
  name: string;
  parentPartyName?: string | null;
  color: string;
  stance: PlatformStance["stance"];
  alignment: number;
  strength: number;
}

export interface BillRecommendations {
  signal: BillSignal | null;
  signalLabel: string;
  parties: BillRecommendationRow[];
  factions: BillRecommendationRow[];
}

function signalLabel(signal: BillSignal): string {
  if (signal.issue) {
    const issue = CANON_ISSUES.find((row) => row.id === signal.issue!.issueId);
    const direction = signal.issue.direction >= 0 ? "high" : "low";
    return issue
      ? `${issue.name} (${direction}: ${direction === "high" ? issue.high : issue.low})`
      : signal.issue.issueId;
  }
  const economic = signal.axis?.economic ?? 0;
  const social = signal.axis?.social ?? 0;
  return `Economic ${economic.toFixed(1)} / Social ${social.toFixed(1)}`;
}

export async function loadBillRecommendations(
  db: Db,
  bill: Pick<Bill, "countryId" | "provisions" | "legislationTypeId">
): Promise<BillRecommendations> {
  if (bill.countryId !== "TER") {
    return { signal: null, signalLabel: "", parties: [], factions: [] };
  }
  let policyOptions: LegislationType["policyOptions"] = undefined;
  if (bill.legislationTypeId) {
    const legislationType = await legislationTypesCollection(db).findOne(
      { _id: bill.legislationTypeId },
      { projection: { policyOptions: 1 } }
    );
    policyOptions = legislationType?.policyOptions;
  }
  const provisionTypeIds = Array.from(
    new Set(
      (bill.provisions ?? [])
        .map((provision) => (provision as { legislationTypeId?: string }).legislationTypeId)
        .filter((id): id is string => Boolean(id))
    )
  );
  const optionsByTypeId: Record<string, LegislationType["policyOptions"]> = {};
  if (provisionTypeIds.length > 0) {
    const provisionTypes = await legislationTypesCollection(db)
      .find({ _id: { $in: provisionTypeIds } }, { projection: { _id: 1, policyOptions: 1 } })
      .toArray();
    for (const type of provisionTypes) optionsByTypeId[type._id] = type.policyOptions;
  }
  const signal = billSignalFromProvision(
    bill.provisions as
      | Array<{
          type?: string;
          legislationTypeId?: string;
          policyOptionId?: string;
          effectDirection?: number;
          economic?: number;
          social?: number;
        }>
      | undefined,
    policyOptions,
    optionsByTypeId
  );
  if (!signal) {
    return {
      signal: null,
      signalLabel: "No clear ideological direction",
      parties: [],
      factions: [],
    };
  }
  const [parties, caucuses] = await Promise.all([
    politicalPartiesCollection(db).find({ countryId: "TER" }).toArray(),
    caucusesCollection(db).find({ countryId: "TER", disbandedAt: null }).toArray(),
  ]);
  const partyRows: BillRecommendationRow[] = [];
  const partyBySeq = new Map<
    string,
    { color: string; name: string; positions: PlatformPositions }
  >();
  for (const canonical of canonParties.parties) {
    if (canonical.organization_type !== "membership_party") continue;
    const party = parties.find(
      (row) => row.canonicalPartyId === canonical.id || row.name === canonical.name
    );
    if (!party) continue;
    const positions = party.issuePositions ?? canonicalPartyPlatform(canonical.id);
    partyBySeq.set(String(party.sequentialId), {
      color: canonical.color,
      name: canonical.name,
      positions,
    });
    const stance = platformStance(positions, signal);
    partyRows.push({
      kind: "party",
      id: String(party.sequentialId),
      name: canonical.name,
      color: canonical.color,
      stance: stance.stance,
      alignment: stance.alignment,
      strength: stance.strength,
    });
  }
  const factionRows: BillRecommendationRow[] = [];
  for (const caucus of caucuses) {
    if (!caucus.issuePositions) continue;
    const parent = partyBySeq.get(caucus.partyId);
    const stance = platformStance(caucus.issuePositions, signal);
    factionRows.push({
      kind: "faction",
      id: caucus._id.toString(),
      name: caucus.name,
      parentPartyName: parent?.name ?? null,
      color: caucus.color,
      stance: stance.stance,
      alignment: stance.alignment,
      strength: stance.strength,
    });
  }
  factionRows.sort(
    (a, b) => Math.abs(b.alignment) - Math.abs(a.alignment) || a.name.localeCompare(b.name)
  );
  return {
    signal,
    signalLabel: signalLabel(signal),
    parties: partyRows.sort((a, b) => a.name.localeCompare(b.name)),
    factions: factionRows,
  };
}
