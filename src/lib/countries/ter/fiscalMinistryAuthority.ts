import { ObjectId, type Db } from "mongodb";
import { boundSession } from "@/lib/db/sessionDb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import {
  TERENA_PRIMARY_APPROPRIATIONS,
  type TerenaCashLaw,
  type TerenaSpendingPurpose,
} from "./rules/fiscalAuthority";

/** Shared statutory purposes need current office authority, not twelve invented allocations. */
export async function fenceTerenaFiscalMinistries(
  db: Db,
  law: TerenaCashLaw,
  purposes: readonly TerenaSpendingPurpose[]
) {
  assertTerenaDevelopmentFiscalTarget(db);
  if (!boundSession(db))
    throw new Error("Ministry fiscal authority requires the settlement transaction");
  const positions = [
    ...new Set(
      purposes.flatMap((purpose) => [...TERENA_PRIMARY_APPROPRIATIONS[purpose].ministries])
    ),
  ];
  const [bill, ministers, acting] = await Promise.all([
    billsCollection(db).findOne(
      {
        _id: new ObjectId(law.billId),
        countryId: "TER",
        category: "appropriations",
        status: { $in: ["signed", "veto_override"] },
        "supplyPlan.terenaCashPolicy": law.policy,
      },
      { projection: { _id: 1 } }
    ),
    cabinetMembersCollection(db)
      .find(
        { countryId: "TER", positionId: { $in: positions } },
        { projection: { positionId: 1, nppId: 1, characterId: 1 } }
      )
      .toArray(),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: "president", isActing: true },
        { projection: { nppId: 1, characterId: 1 } }
      )
      .toArray(),
  ]);
  if (!bill) throw new Error("Fiscal settlement requires actual enacted cash law");
  const selected = purposes.map((purpose) => {
    const portfolios: readonly string[] = TERENA_PRIMARY_APPROPRIATIONS[purpose].ministries;
    const holder = ministers.find(
      (minister) =>
        portfolios.includes(minister.positionId) &&
        !!minister.nppId !== !!minister.characterId &&
        !acting.some(
          (office) =>
            (minister.nppId && office.nppId?.equals(minister.nppId)) ||
            (minister.characterId && office.characterId?.equals(minister.characterId))
        )
    );
    if (!holder) throw new Error("Applicable ministry authority is unavailable");
    return holder;
  });
  const distinct = [
    ...new Map(selected.map((holder) => [holder._id.toHexString(), holder])).values(),
  ];
  const fenced = distinct.length
    ? await cabinetMembersCollection(db).bulkWrite(
        distinct.map((holder) => ({
          updateOne: {
            filter: {
              _id: holder._id,
              countryId: "TER",
              positionId: holder.positionId,
              ...(holder.nppId ? { nppId: holder.nppId } : { characterId: holder.characterId }),
            },
            update: { $inc: { fiscalAuthorityRevision: 1 } },
          },
        }))
      )
    : { matchedCount: 0 };
  if (fenced.matchedCount !== distinct.length)
    throw new Error("Ministry authority changed concurrently");
  return distinct.map((holder) => holder._id.toHexString());
}
