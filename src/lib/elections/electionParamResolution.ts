import { ObjectId, type Db } from "mongodb";
import type { Election } from "@/lib/db/types/election";
import { isHexObjectIdString } from "@/lib/utils/objectIdHex";
import { electionsCollection } from "@/lib/db/repositories/elections";

/**
 * True when `id` is a seat slug (e.g. US-president, TER-president), not a
 * 24-char hex ObjectId. Country codes are two or three letters.
 */
export function isElectionRouteSeatId(id: string): boolean {
  if (isHexObjectIdString(id)) return false;
  const parts = id.split("-");
  if (parts.length < 2) return false;
  return /^[A-Z]{2,3}$/.test(parts[0] ?? "");
}

/** Active special presidential contest for a country, if one is under way. */
export async function findActiveSpecialPresidentElection(
  db: Db,
  countryCode: string
): Promise<Election | null> {
  if (!/^[A-Z]{2,3}$/.test(countryCode)) return null;
  const rows = await electionsCollection(db)
    .find({ seatId: `${countryCode}-special_president`, status: "active" })
    .sort({ cycle: -1 })
    .limit(1)
    .toArray();
  return rows[0] ?? null;
}

async function findElectionForSeatId(db: Db, seatId: string): Promise<Election | null> {
  const elections = await electionsCollection(db)
    .find({ seatId, status: { $ne: "cancelled" } })
    .sort({ cycle: -1 })
    .limit(10)
    .toArray();
  const chosen =
    elections.find((e) => e.status === "active") ??
    elections.find((e) => e.status === "upcoming") ??
    elections[0] ??
    null;
  if (chosen && chosen.electionType === "president" && chosen.status !== "active") {
    const special = await findActiveSpecialPresidentElection(db, seatId.split("-")[0] ?? "");
    if (special) return special;
  }
  return chosen;
}

export type ResolveElectionRouteParamResult =
  { ok: true; election: Election } | { ok: false; reason: "invalid_id" | "not_found" };

/**
 * Resolve a dynamic elections route segment: Mongo ObjectId or seatId (e.g. US-president).
 * Prefer active, then upcoming, then most recent by cycle (same as election detail GET without ?cycle=).
 */
export async function resolveElectionRouteParam(
  db: Db,
  electionId: string
): Promise<ResolveElectionRouteParamResult> {
  if (isElectionRouteSeatId(electionId)) {
    const election = await findElectionForSeatId(db, electionId);
    return election ? { ok: true, election } : { ok: false, reason: "not_found" };
  }
  try {
    const oid = new ObjectId(electionId);
    const election = await electionsCollection(db).findOne({ _id: oid });
    return election ? { ok: true, election } : { ok: false, reason: "not_found" };
  } catch {
    return { ok: false, reason: "invalid_id" };
  }
}
