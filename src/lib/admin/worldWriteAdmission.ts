import type { Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { normalizeMaintenanceMode, type MaintenanceMode } from "@/lib/maintenanceStatus";
import { readActiveWorldMaintenanceLease } from "./worldMaintenanceCustody";

export interface WorldWriteSnapshot {
  resetAdmissionId: string | null;
  processingKind: string | null;
  maintenanceMode: MaintenanceMode;
}

export interface WorldWriteBlock {
  status: 409;
  error: string;
  code: "world_reset_in_progress" | "maintenance_in_progress";
}

const RESET_IN_PROGRESS_MESSAGE =
  "The world is reserved for backup, reset or restoration. Try again when maintenance ends.";
const MAINTENANCE_MESSAGE = "The game is under maintenance. Try again shortly.";
const DESTRUCTIVE_PROCESSING_KINDS = new Set(["economyReset", "stockTaxMigration"]);

/** Any method that can change server or database state. */
export function isWorldWriteMethod(method: string): boolean {
  const normalized = method.toUpperCase();
  return normalized !== "GET" && normalized !== "HEAD" && normalized !== "OPTIONS";
}

/**
 * Auth and account-recovery routes must stay usable while maintenance is on so
 * an administrator can sign in and recover access. Reset admission still
 * blocks them because any account write can change the world snapshot.
 */
export function isAuthMutationPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

/**
 * Admin routes carry their own role guards. Passing them through to those
 * guards during maintenance preserves the real 401/403 response for
 * non-admins and lets administrators keep working.
 */
export function isAdminRoutePath(pathname: string): boolean {
  return pathname === "/api/admin" || pathname.startsWith("/api/admin/");
}

function isSealedForWrites(snapshot: WorldWriteSnapshot): boolean {
  return (
    snapshot.maintenanceMode === "full" ||
    (snapshot.processingKind !== null && DESTRUCTIVE_PROCESSING_KINDS.has(snapshot.processingKind))
  );
}

/** True only when the proxy needs the signed-in session to decide. */
export function worldWriteNeedsAdmin(snapshot: WorldWriteSnapshot, pathname: string): boolean {
  if (snapshot.resetAdmissionId !== null) return false;
  if (!isSealedForWrites(snapshot)) return false;
  return !isAuthMutationPath(pathname) && !isAdminRoutePath(pathname);
}

/** Decide whether a mutating request may proceed past the proxy. */
export function worldWriteRefusal(input: {
  method: string;
  pathname: string;
  snapshot: WorldWriteSnapshot;
  isAdmin: boolean;
  singleplayer: boolean;
}): WorldWriteBlock | null {
  if (input.singleplayer || !isWorldWriteMethod(input.method)) return null;
  if (input.snapshot.resetAdmissionId !== null) {
    return { status: 409, error: RESET_IN_PROGRESS_MESSAGE, code: "world_reset_in_progress" };
  }
  if (!isSealedForWrites(input.snapshot)) return null;
  if (isAuthMutationPath(input.pathname) || isAdminRoutePath(input.pathname)) return null;
  if (input.isAdmin) return null;
  return { status: 409, error: MAINTENANCE_MESSAGE, code: "maintenance_in_progress" };
}

function normalizeResetAdmissionId(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function normalizeProcessingKind(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

/**
 * Read the authoritative maintenance and reset-admission markers on every
 * mutation. Do not cache this read: a cached "clear" result would miss a claim
 * and let a write race a backup or reset.
 */
export async function loadCurrentWorldWriteSnapshot(): Promise<WorldWriteSnapshot> {
  return loadWorldWriteSnapshot(await getDb());
}

export async function loadWorldWriteSnapshot(db: Db): Promise<WorldWriteSnapshot> {
  const [state, config] = await Promise.all([
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { resetAdmissionId: 1, processingKind: 1 } }
    ),
    gameConfigCollection(db).findOne({ _id: "default" }, { projection: { maintenanceMode: 1 } }),
  ]);
  let resetAdmissionId = normalizeResetAdmissionId(state?.resetAdmissionId);
  // An exclusive custody lease blocks writes as well, including when a process
  // died after taking custody and left only the expiring lease behind.
  if (!resetAdmissionId) {
    const lease = await readActiveWorldMaintenanceLease(db);
    if (lease) resetAdmissionId = `maintenance-lease:${lease.kind}`;
  }
  return {
    resetAdmissionId,
    processingKind: normalizeProcessingKind(state?.processingKind),
    maintenanceMode: normalizeMaintenanceMode(config?.maintenanceMode),
  };
}
