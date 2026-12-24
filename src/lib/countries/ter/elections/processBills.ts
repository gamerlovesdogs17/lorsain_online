import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { runBillLifecycleForCountry } from "@/lib/turn/billLifecycle/dispatch";
import type { BillLifecycleRuntimeContext } from "@/lib/turn/billLifecycle/types";
import { TER_NATIONAL_CONFIG } from "./billLifecycle";
import { scheduleTerenaNpcBusiness } from "../legislature/scheduling";
import { processNpcPresidentialPriorities } from "@/lib/turn/npp/npcExecutiveHost";

export async function processTerenaBills(now: Date, context?: BillLifecycleRuntimeContext) {
  const db = context?.db ?? (await getDb());
  const currentTurn = context?.currentTurn ?? (await getGameState(db))?.currentTurn ?? 1;
  await processNpcPresidentialPriorities(db, { now, currentTurn });
  await scheduleTerenaNpcBusiness(db, now, currentTurn);
  return runBillLifecycleForCountry(TER_NATIONAL_CONFIG, now, { ...context, db, currentTurn });
}
