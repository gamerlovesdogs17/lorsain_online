/** Pure guards and planning rules for the native Terena world reset. */

export const TERENA_NATIVE_PRESET = "2028-default";
export const TERENA_RESET_CONFIRMATION = "RESET TERENA";
export const TERENA_DEV_DATABASE_PATTERN = /^lorsain-2-dev-terena-[a-z0-9-]+$/;
export const TERENA_RESET_DATABASE_ENV = "TERENA_NATIVE_RESET_DATABASE";

export interface TerenaResetGuardInput {
  databaseName: string;
  applicationDatabaseName: string;
  explicitAllowedDatabase: string | null;
  mongoHosts: readonly string[];
  replicaSet: string | null;
  isWritablePrimary: boolean;
}

export interface TerenaResetGuardResult {
  allowed: boolean;
  targetKind: "isolated-development" | "explicit-allowlist" | null;
  reasons: string[];
}

export function isLocalMongoHost(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

/** The reset is allowed only on the selected application database of a local replica set. */
export function terenaNativeResetGuard(input: TerenaResetGuardInput): TerenaResetGuardResult {
  const reasons: string[] = [];
  let targetKind: TerenaResetGuardResult["targetKind"] = null;
  const databaseName = input.databaseName.trim();
  if (!databaseName || databaseName !== input.applicationDatabaseName) {
    reasons.push("The connected database is not the database this application selects.");
  }
  if (TERENA_DEV_DATABASE_PATTERN.test(databaseName)) {
    targetKind = "isolated-development";
  } else if (
    input.explicitAllowedDatabase &&
    input.explicitAllowedDatabase.trim() === databaseName
  ) {
    targetKind = "explicit-allowlist";
  } else {
    reasons.push(
      "Native Terena reset only accepts a database named lorsain-2-dev-terena-* or the exact name in the reset allowlist."
    );
  }
  const hosts = input.mongoHosts.map((host) => host.trim()).filter(Boolean);
  if (hosts.length === 0 || hosts.some((host) => !isLocalMongoHost(host))) {
    reasons.push("Native Terena reset requires a local MongoDB replica set primary.");
    targetKind = null;
  }
  if (input.replicaSet !== "rs0" || input.isWritablePrimary !== true) {
    reasons.push("Native Terena reset requires the writable rs0 replica set primary.");
  }
  return { allowed: reasons.length === 0, targetKind, reasons };
}

export function terenaResetConfirmationMatches(value: string | null | undefined): boolean {
  return (value ?? "").trim() === TERENA_RESET_CONFIRMATION;
}

export function allowedResetDatabaseFromEnv(envValue: string | null | undefined): string | null {
  const trimmed = (envValue ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}
