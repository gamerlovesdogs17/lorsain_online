import type { Db } from "mongodb";
import { withWorldResetAdmission } from "@/lib/admin/resetAdmission";

/** Keep paused-opening eligibility on the lock's atomic claim, not only its preceding read. */
export function withTerenaOpeningAdmission<T>(db: Db, work: () => Promise<T>): Promise<T> {
  return withWorldResetAdmission(db, work, undefined, {
    preset: "2028-default",
    currentTurn: { $in: [0, 1] },
    isActive: false,
  });
}
