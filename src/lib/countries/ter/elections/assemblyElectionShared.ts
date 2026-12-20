import type { ObjectId } from "mongodb";
import type { ElectionCandidate } from "@/lib/db/types/election";

export function isoDate(value: Date | undefined): string | null {
  if (!value || !Number.isFinite(value.getTime())) return null;
  return value.toISOString().slice(0, 10);
}

export function dateFromIso(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid Assembly mandate date");
  return new Date(`${value}T00:00:00Z`);
}

export function hasHolder(official: {
  characterId?: ObjectId | null;
  nppId?: ObjectId | null;
  seatsHeld?: number;
}): boolean {
  return (official.characterId != null || official.nppId != null) && (official.seatsHeld ?? 1) > 0;
}

export function constituencyOf(official: {
  constituencyId?: string;
  constituency?: string;
  state?: string;
}): string {
  return official.constituencyId ?? official.constituency ?? official.state ?? "UNKNOWN";
}

export function holderIdentity(holder: {
  nppId?: ObjectId | null;
  characterId?: ObjectId | null;
  isNPP?: boolean;
}): string | null {
  if (holder.nppId) return `npp:${holder.nppId.toHexString()}`;
  if (holder.characterId) return `player:${holder.characterId.toHexString()}`;
  return null;
}

export function candidateIdentity(
  candidate: Pick<ElectionCandidate, "isNPP" | "nppId" | "characterId">
) {
  return candidate.isNPP
    ? `npp:${(candidate.nppId ?? candidate.characterId).toHexString()}`
    : `player:${candidate.characterId.toHexString()}`;
}
