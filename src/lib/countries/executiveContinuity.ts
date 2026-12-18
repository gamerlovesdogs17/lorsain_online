/**
 * Presidential resignation retains each country's constitutional continuity.
 * continueCountryExecutiveAfterResignation runs inside the vacancy transaction.
 */
import type { Db } from "mongodb";
import type { ElectedOfficial } from "@/lib/db/types/officials";

type ContinuityHandler = (db: Db, official: ElectedOfficial, now: Date) => Promise<void>;

const handlers: Readonly<Record<string, ContinuityHandler | undefined>> = {
  TER: async (db, official, now) => {
    const { continueTerenaPresidentElectAfterResignation } =
      await import("./ter/elections/presidentialVacancy");
    await continueTerenaPresidentElectAfterResignation(db, official, now);
  },
};

export async function prepareCountryExecutiveResignation(
  db: Db,
  official: ElectedOfficial,
  now: Date
): Promise<boolean> {
  if (official.countryId !== "TER" || official.officeType !== "president" || !official.isActing)
    return false;
  const { prepareTerenaActingResignation } = await import("./ter/elections/presidentialVacancy");
  await prepareTerenaActingResignation(db, official, now);
  return true;
}

export async function continueCountryExecutiveAfterResignation(
  db: Db,
  official: ElectedOfficial,
  now: Date
): Promise<void> {
  const handler = handlers[official.countryId ?? "US"];
  if (!handler || official.officeType !== "president") return;
  await handler(db, official, now);
}
