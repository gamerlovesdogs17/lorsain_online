import type { Db, ObjectId } from "mongodb";
import type { Bill } from "@/lib/db/types/legislation";
import type { LegislatureCommandResult } from "@/lib/legislature/commands/types";
import { scheduleTerenaBill } from "./scheduling";
import { designateTerenaPriority } from "./priority";

/** Country-owned authority dispatch leaves other native legislatures unchanged. */
export async function performTerenaAgendaAction(
  db: Db,
  input: {
    countryId: string;
    bill: Bill;
    actorId: ObjectId;
    action: string;
    now: Date;
    turn: number;
  }
): Promise<LegislatureCommandResult | undefined> {
  if (input.action === "designate_priority") {
    if (input.countryId !== "TER" || input.bill.countryId !== "TER")
      return {
        status: 409,
        body: { error: "This legislature does not use Terena priority designations." },
      };
    return designateTerenaPriority(db, {
      billId: input.bill._id,
      actorId: input.actorId,
      actorKind: "character",
      now: input.now,
    });
  }
  if (input.countryId !== "TER" || input.bill.countryId !== "TER") return;
  if (input.action === "decline_floor_vote")
    return { status: 409, body: { error: "The Speaker may schedule business, not reject it." } };
  if (input.action === "open_floor_vote")
    return scheduleTerenaBill(db, {
      billId: input.bill._id,
      actorId: input.actorId,
      actorKind: "character",
      now: input.now,
      turn: input.turn,
    });
}
