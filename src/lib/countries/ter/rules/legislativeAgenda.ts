/** Scheduling opens deliberation, never rejects otherwise eligible business. */
export function isTerenaAgendaBill(bill: {
  countryId?: string;
  status: string;
  originChamber: string;
  currentChamber: string;
  floorLeadershipGate?: boolean;
}): boolean {
  return (
    bill.countryId === "TER" &&
    bill.status === "proposed" &&
    bill.originChamber === "terAssembly" &&
    bill.currentChamber === "terAssembly" &&
    bill.floorLeadershipGate === true
  );
}
import constitution from "../data/terena_constitution.json";

export function usesTerenaSpeakerAgenda(countryId: string): boolean {
  return countryId === "TER";
}

export function terenaFilingRequiresAgenda(
  bill: { countryId?: string; status: string },
  immediatelyEnacted: boolean
): boolean {
  return bill.countryId === "TER" && bill.status === "active" && !immediatelyEnacted;
}

export function mayDesignateTerenaPriority(used: number): boolean {
  return (
    Number.isSafeInteger(used) && used >= 0 && used < constitution.president.priority_bills_per_year
  );
}
