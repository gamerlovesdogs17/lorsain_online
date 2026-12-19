import type { Db } from "mongodb";
import { fiscalPeriod } from "@/lib/appropriations/rules";
import { tableBaselineBills } from "@/lib/appropriations/baselineBills";
import { billsCollection } from "@/lib/db/repositories/bills";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { executePresidentialBillAction } from "@/lib/presidentialBillAction";
import { assertTerenaDevelopmentFiscalTarget } from "../developmentFiscalTarget";
import {
  isTerenaAnnualRenewalProposal,
  terenaApprovedRenewalFilingPeriods,
} from "../rules/fiscalContinuation";
import { scheduleTerenaNpcBusiness } from "./scheduling";

const TERENA_FISCAL_START_TURN = 40;

/**
 * File approved annual renewals through the ordinary Assembly lifecycle and
 * submit passed renewals to the seated native President for assent.
 */
export async function processTerenaApprovedFiscalHost(
  db: Db,
  turn: number,
  preset?: string
): Promise<number> {
  if (preset !== "2028-default") return 0;
  if (!/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(db.databaseName ?? "")) return 0;
  assertTerenaDevelopmentFiscalTarget(db);

  const bills = await billsCollection(db)
    .find(
      { countryId: "TER", "supplyPlan.terenaCashPolicy": "TER-DEV-FISCAL-1" },
      {
        projection: {
          countryId: 1,
          category: 1,
          originChamber: 1,
          currentChamber: 1,
          supplyPlan: 1,
          provisions: 1,
          status: 1,
          supplyOutcome: 1,
        },
      }
    )
    .toArray();
  const filedPeriods = new Set(
    bills.filter(isTerenaAnnualRenewalProposal).map((bill) => bill.supplyPlan!.periodStart)
  );
  const periods = terenaApprovedRenewalFilingPeriods(
    fiscalPeriod(turn, TERENA_FISCAL_START_TURN),
    true
  );
  let filed = 0;
  for (const periodStart of periods) {
    if (filedPeriods.has(periodStart)) continue;
    filed += await tableBaselineBills(
      db,
      [
        {
          countryId: "TER",
          chamber: "terAssembly",
          officeType: "terAssembly",
          periodStart,
          terenaCashPolicy: "TER-DEV-FISCAL-1",
        },
      ],
      turn,
      preset
    );
  }
  if (filed > 0) await scheduleTerenaNpcBusiness(db, new Date(), turn);

  const enrolled = await billsCollection(db)
    .find(
      {
        countryId: "TER",
        status: "enrolled",
        "supplyPlan.terenaCashPolicy": "TER-DEV-FISCAL-1",
      },
      {
        projection: {
          countryId: 1,
          category: 1,
          originChamber: 1,
          currentChamber: 1,
          supplyPlan: 1,
          provisions: 1,
          status: 1,
          supplyOutcome: 1,
          votes: 1,
          votesFor: 1,
          votesAgainst: 1,
        },
      }
    )
    .toArray();
  const passed = enrolled.filter(
    (bill) =>
      isTerenaAnnualRenewalProposal(bill) &&
      Object.keys(bill.votes ?? {}).length > 0 &&
      (bill.votesFor ?? 0) > (bill.votesAgainst ?? 0)
  );
  if (passed.length === 0) return filed;
  const president = await electedOfficialsCollection(db).findOne({
    countryId: "TER",
    officeType: "president",
    nppId: { $ne: null },
    isNPP: true,
  });
  if (!president?.nppId) return filed;
  for (const bill of passed) {
    const assent = await executePresidentialBillAction(
      db,
      bill._id,
      president.nppId,
      "sign",
      undefined,
      "npp"
    );
    if (!assent.success) {
      throw new Error(`Terena renewal assent failed: ${assent.error ?? "unknown error"}`);
    }
  }
  return filed;
}
