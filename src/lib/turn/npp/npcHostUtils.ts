import { ObjectId } from "mongodb";

export function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function toObjectId(value: unknown): ObjectId | null {
  return value instanceof ObjectId ? value : null;
}

export function shortText(value: string, max: number): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 3).trimEnd()}...`;
}
