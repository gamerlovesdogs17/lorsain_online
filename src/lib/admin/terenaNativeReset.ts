/**
 * Native Terena 2028 reset for the administrator interface.
 *
 * Preconditions: a verified backup of the unchanged world, the selected
 * application database, a local rs0 primary, and an explicit typed
 * confirmation. The world is sealed in maintenance mode, outgoing characters
 * are retired or deleted with accounts preserved by default, world collections
 * are cleared, and the guarded isolated-development bootstrap rebuilds the
 * native opening. The world stays paused and in maintenance for review.
 */
import path from "node:path";
import type { Db, Filter } from "mongodb";
import type { User } from "@/lib/db/types/user";
import { createAdminLog } from "@/lib/adminLog";
import { flushRecordAudit } from "@/lib/audit/recordAudit";
import { getValidatedEnv } from "@/lib/config/validatedEnv";
import { readEnv } from "@/lib/config";
import {
  dropWorldCollectionIfPresent,
  listWorldCollectionNames,
} from "@/lib/db/repositories/rawCollections";
import { billsCollection } from "@/lib/db/repositories/bills";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { countersCollection } from "@/lib/db/repositories/counters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { usersCollection } from "@/lib/db/repositories/users";
import { enableMaintenanceMode } from "@/lib/maintenanceStatus";
import { invalidateGameStateCache } from "@/lib/gameState";
import { runRequiredStartupMigrations } from "@/lib/migrations/startupMigrations";
import { resolveMongoDbName } from "@/lib/mongodb";
import { initializeGameState } from "@/lib/turn/turnInitialization";
import { bootstrapGameWorld, type BootstrapOptions } from "./bootstrapGameWorld";
import { applyPreservedFieldContracts } from "./resetContract/applyPreservedFieldContracts";
import { purgeOldCatalogueOverrides } from "./resetContract/purgeOldCatalogueOverrides";
import { assertResetDatabaseMatchesApplication } from "./resetPreflight";
import { withWorldResetAdmission } from "./resetAdmission";
import { MAINTENANCE_LEASE_DOC_ID, MUTATION_TICKET_KIND } from "./worldMaintenanceCustody";
import { clearCountedRuntimeCollections } from "./resetWorld/cleanupCollections";
import { archiveOutgoingWorld } from "./resetWorld/archiveOutgoingWorld";
import { getPreservedCollectionNames } from "./seed/seedManifest";
import {
  computeTerenaWorldDigest,
  createTerenaWorldBackup,
  defaultTerenaBackupRoot,
  listRecentTerenaBackups,
  readTerenaWorldFingerprint,
  verifyTerenaBackupDirectory,
  type TerenaBackupSummary,
} from "./terenaBackup";
import { readTerenaOfficeSummary, type TerenaOfficeSummary } from "./terenaOfficeSummary";
import {
  TERENA_NATIVE_PRESET,
  TERENA_RESET_CONFIRMATION,
  TERENA_RESET_DATABASE_ENV,
  allowedResetDatabaseFromEnv,
  terenaNativeResetGuard,
  terenaResetConfirmationMatches,
} from "./terenaResetRules";

const ADMIN_OR: Filter<User>[] = [{ isAdmin: true }, { role: "admin" }];
const ADMIN_FILTER: Filter<User> = { $or: ADMIN_OR };
const USABLE_ADMIN_FILTER: Filter<User> = { isBanned: { $ne: true }, $or: ADMIN_OR };

export interface TerenaResetGuardView {
  allowed: boolean;
  targetKind: "isolated-development" | "explicit-allowlist" | null;
  reasons: string[];
}

export interface TerenaWorldPreview {
  databaseName: string;
  applicationDatabaseName: string | null;
  mongoHosts: string[];
  replicaSet: string | null;
  isWritablePrimary: boolean;
  preset: string | null;
  currentTurn: number | null;
  currentYear: number | null;
  startingYear: number | null;
  isActive: boolean;
  isProcessing: boolean;
  maintenanceMode: string | null;
  counts: {
    collections: number;
    users: number;
    administrators: number;
    usableAdministrators: number;
    playerAccounts: number;
    characters: number;
    npps: number;
    electedOfficials: number;
    elections: number;
    bills: number;
  };
  offices: TerenaOfficeSummary | null;
  guard: TerenaResetGuardView;
  backups: TerenaBackupSummary[];
  nativePreset: string;
  confirmationText: string;
  localReplica: { mongoHosts: string[]; replicaSet: string | null; isWritablePrimary: boolean };
}

export interface TerenaResetOutcome {
  status: number;
  body: Record<string, unknown>;
}

function applicationDatabaseName(): string | null {
  try {
    return resolveMongoDbName(getValidatedEnv());
  } catch {
    return null;
  }
}

async function readMongoGuardInfo(
  db: Db
): Promise<{ mongoHosts: string[]; replicaSet: string | null; isWritablePrimary: boolean }> {
  const mongoHosts = (db.client?.options?.hosts ?? [])
    .map((host) => host.host ?? "")
    .filter((host) => host.length > 0);
  try {
    const hello = await db.admin().command({ hello: 1 });
    return {
      mongoHosts,
      replicaSet: typeof hello.setName === "string" ? hello.setName : null,
      isWritablePrimary: hello.isWritablePrimary === true,
    };
  } catch {
    return { mongoHosts, replicaSet: null, isWritablePrimary: false };
  }
}

function guardFor(
  db: Db,
  mongo: { mongoHosts: string[]; replicaSet: string | null; isWritablePrimary: boolean }
): TerenaResetGuardView {
  return terenaNativeResetGuard({
    databaseName: db.databaseName,
    applicationDatabaseName: applicationDatabaseName() ?? "",
    explicitAllowedDatabase: allowedResetDatabaseFromEnv(readEnv(TERENA_RESET_DATABASE_ENV)),
    mongoHosts: mongo.mongoHosts,
    replicaSet: mongo.replicaSet,
    isWritablePrimary: mongo.isWritablePrimary,
  });
}

/** Inspect the selected world, native offices, reset guards and recent backups. */
export async function inspectTerenaWorld(db: Db): Promise<TerenaWorldPreview> {
  const mongo = await readMongoGuardInfo(db);
  const [
    state,
    config,
    listed,
    users,
    admins,
    usableAdmins,
    players,
    characters,
    npps,
    officials,
    elections,
    bills,
  ] = await Promise.all([
    gameStateCollection(db).findOne({ _id: "current" }),
    gameConfigCollection(db).findOne({ _id: "default" }, { projection: { maintenanceMode: 1 } }),
    db.listCollections({}, { nameOnly: true }).toArray(),
    usersCollection(db).countDocuments(),
    usersCollection(db).countDocuments(ADMIN_FILTER),
    usersCollection(db).countDocuments(USABLE_ADMIN_FILTER),
    usersCollection(db).countDocuments({ role: "player" }),
    charactersCollection(db).countDocuments(),
    nppsCollection(db).countDocuments(),
    electedOfficialsCollection(db).countDocuments(),
    electionsCollection(db).countDocuments(),
    billsCollection(db).countDocuments(),
  ]);
  const currentTurn = typeof state?.currentTurn === "number" ? state.currentTurn : null;
  const guard = guardFor(db, mongo);
  const offices =
    state?.preset === TERENA_NATIVE_PRESET && currentTurn !== null
      ? await readTerenaOfficeSummary(db, currentTurn).catch(() => null)
      : null;
  const backups = await listRecentTerenaBackups(defaultTerenaBackupRoot()).catch(() => []);
  return {
    databaseName: db.databaseName,
    applicationDatabaseName: applicationDatabaseName(),
    mongoHosts: mongo.mongoHosts,
    replicaSet: mongo.replicaSet,
    isWritablePrimary: mongo.isWritablePrimary,
    preset: state?.preset ?? null,
    currentTurn,
    currentYear: typeof state?.currentYear === "number" ? state.currentYear : null,
    startingYear: typeof state?.startingYear === "number" ? state.startingYear : null,
    isActive: state?.isActive === true,
    isProcessing: state?.isProcessing === true,
    maintenanceMode: config?.maintenanceMode == null ? null : String(config.maintenanceMode),
    counts: {
      collections: listed.filter((entry) => !entry.name.startsWith("system.")).length,
      users,
      administrators: admins,
      usableAdministrators: usableAdmins,
      playerAccounts: players,
      characters,
      npps,
      electedOfficials: officials,
      elections,
      bills,
    },
    offices,
    guard,
    backups,
    nativePreset: TERENA_NATIVE_PRESET,
    confirmationText: TERENA_RESET_CONFIRMATION,
    localReplica: mongo,
  };
}

/**
 * Create and verify a backup under the same write admission used by reset.
 * The audit record is written and flushed before the snapshot so the backup
 * includes it and its digest stays valid for a later reset.
 */
export async function createTerenaResetBackup(
  db: Db,
  adminUsername: string,
  options: { backupRoot?: string } = {}
): Promise<TerenaBackupSummary> {
  return withWorldResetAdmission(
    db,
    async (admission) => {
      const created = await createTerenaWorldBackup(db, {
        backupRoot: options.backupRoot,
        ...(admission?.assertCustody ? { assertCustody: admission.assertCustody } : {}),
        beforeSnapshot: async (info) => {
          await createAdminLog(
            {
              category: "system",
              action: "terena_reset_backup_created",
              username: db.databaseName,
              adminUsername,
              details: `Pre-reset backup ${info.backupId} snapshot for ${db.databaseName}`,
            },
            db
          );
          await flushRecordAudit(db);
        },
      });
      const manifest = created.manifest;
      return {
        backupId: manifest.backupId,
        createdAt: manifest.createdAt,
        databaseName: manifest.databaseName,
        totalDocuments: manifest.totalDocuments,
        totalBytes: manifest.totalBytes,
        collections: manifest.collections.length,
        verified: true,
      };
    },
    undefined,
    undefined,
    { touchState: false }
  );
}

/**
 * Clear every world collection except preserved account, audit and community
 * records. `activityLog` stays because account history shares the collection
 * with disposable world activity already filtered by clearCountedRuntimeCollections.
 */
async function clearTerenaWorldCollections(
  db: Db,
  log: (message: string) => void,
  assertCustody?: () => Promise<void>
): Promise<void> {
  await assertCustody?.();
  await clearCountedRuntimeCollections(db);
  await applyPreservedFieldContracts(db);
  const overrides = await purgeOldCatalogueOverrides(db);
  if (overrides > 0)
    log(`Removed ${overrides} saved electorate priorities naming retired law types`);
  const preserved = new Set(getPreservedCollectionNames());
  preserved.add("activityLog");
  preserved.add("counters");
  // Sequence counters reset, but custody docs must outlive teardown.
  await countersCollection<{ _id: string; kind?: string }>(db).deleteMany({
    $and: [{ _id: { $ne: MAINTENANCE_LEASE_DOC_ID } }, { kind: { $ne: MUTATION_TICKET_KIND } }],
  });
  const names = await listWorldCollectionNames(db);
  let dropped = 0;
  for (const name of names) {
    if (preserved.has(name)) continue;
    await assertCustody?.();
    await dropWorldCollectionIfPresent(db, name);
    dropped += 1;
  }
  log(`Cleared ${dropped} world collection(s); preserved accounts, audit and community records`);
}

export interface TerenaFinalStateView {
  preset: string | null;
  currentTurn: number | null;
  currentYear: number | null;
  startingYear: number | null;
  isActive: boolean;
  nextScheduledTurn: number | null;
  developmentPreset: string | null;
}

export function terenaResetFinalStateProblems(state: TerenaFinalStateView | null): string[] {
  const problems: string[] = [];
  if (!state) return ["The fresh game state is missing."];
  if (state.preset !== TERENA_NATIVE_PRESET)
    problems.push("The fresh world preset is not 2028-default.");
  if (state.currentTurn !== 1) problems.push("The fresh world is not at Turn 1.");
  if (state.currentYear !== 2028 || state.startingYear !== 2028) {
    problems.push("The fresh world calendar year is not 2028.");
  }
  if (state.isActive !== false || state.nextScheduledTurn !== null) {
    problems.push("The fresh world is not paused.");
  }
  if (state.developmentPreset !== TERENA_NATIVE_PRESET) {
    problems.push("The native development initialization marker is missing.");
  }
  return problems;
}

/** Run the guarded native Terena reset. Destructive work only starts after every check passes. */
export async function resetTerenaNativeWorld(
  db: Db,
  options: {
    adminUsername: string;
    retainPlayerAccounts: boolean;
    confirmation: string;
    backupId: string;
    backupRoot?: string;
    log?: (message: string) => void;
  }
): Promise<TerenaResetOutcome> {
  if (!terenaResetConfirmationMatches(options.confirmation)) {
    return {
      status: 400,
      body: { error: `Type ${TERENA_RESET_CONFIRMATION} exactly to confirm the native reset.` },
    };
  }
  const mongo = await readMongoGuardInfo(db);
  const guard = guardFor(db, mongo);
  if (!guard.allowed) {
    return { status: 409, body: { error: guard.reasons.join(" "), reasons: guard.reasons } };
  }
  try {
    assertResetDatabaseMatchesApplication(getValidatedEnv(), db.databaseName, "connected database");
  } catch (error) {
    return { status: 409, body: { error: error instanceof Error ? error.message : String(error) } };
  }
  const backupRoot = path.resolve(options.backupRoot ?? defaultTerenaBackupRoot());
  const logs: string[] = [];
  const log = (message: string) => {
    logs.push(message);
    options.log?.(message);
  };
  let backupId = options.backupId;
  try {
    // The claim only sets resetAdmissionId, so the digest and fingerprint still
    // describe the world as it was before the claim.
    return await withWorldResetAdmission(
      db,
      async (admission) => {
        const verification = await verifyTerenaBackupDirectory(backupRoot, options.backupId);
        if (!verification.ok || !verification.manifest) {
          return {
            status: 409,
            body: {
              error: "Create and verify a backup of this world before resetting.",
              details: verification.failures,
            },
          };
        }
        if (verification.manifest.databaseName !== db.databaseName) {
          return { status: 409, body: { error: "That backup belongs to a different database." } };
        }
        const currentFingerprint = await readTerenaWorldFingerprint(db);
        if (JSON.stringify(currentFingerprint) !== JSON.stringify(verification.manifest.world)) {
          return {
            status: 409,
            body: {
              error:
                "The world changed since that backup was made. Create a new backup before resetting.",
            },
          };
        }
        if (verification.manifest.worldDigest) {
          const currentDigest = await computeTerenaWorldDigest(db);
          if (currentDigest !== verification.manifest.worldDigest) {
            return {
              status: 409,
              body: {
                error:
                  "The world changed since that backup was made. Create a new backup before resetting.",
              },
            };
          }
        }
        backupId = verification.manifest.backupId;
        await admission?.assertCustody?.();
        await enableMaintenanceMode(db, {
          reason:
            "Native Terena reset in progress. The world reopens after an administrator verifies it.",
          enabledBy: options.adminUsername,
        });
        await gameStateCollection(db).updateOne(
          { _id: "current" },
          { $set: { isActive: false, updatedAt: new Date() } }
        );
        log("World sealed: maintenance mode on and turn processing stopped");

        const now = new Date();
        await admission?.assertCustody?.();
        const archived = await archiveOutgoingWorld(
          db,
          {
            deleteProfiles: !options.retainPlayerAccounts,
            preset: TERENA_NATIVE_PRESET,
            now,
          },
          log
        );
        await admission?.assertCustody?.();
        await charactersCollection(db).deleteMany({});
        log(
          options.retainPlayerAccounts
            ? `Retired ${archived.profileCounts.charactersRetired ?? 0} character(s); player accounts kept`
            : `Deleted ${archived.profileCounts.charactersDeleted ?? 0} character(s) and ${archived.profileCounts.usersDeleted ?? 0} player account(s); staff accounts kept`
        );

        await clearTerenaWorldCollections(db, log, admission?.assertCustody);
        await admission?.assertCustody?.();

        const initial = await initializeGameState(db);
        const placeholder = await gameStateCollection(db).updateOne(
          { _id: "current", worldEpochId: initial.worldEpochId, isActive: false },
          {
            $set: {
              preset: TERENA_NATIVE_PRESET,
              startingYear: 2028,
              currentYear: 2028,
              currentTurn: 0,
              isActive: false,
              isProcessing: false,
              nextScheduledTurn: null,
            },
          }
        );
        if (placeholder.matchedCount !== 1) {
          throw new Error("Fresh world clock custody changed before native initialization.");
        }
        // The native seed claims its own opening admission, so the teardown claim is released first.
        if (admission) {
          await gameStateCollection(db).updateOne(
            { _id: "current", resetAdmissionId: admission.id },
            { $set: { resetAdmissionId: null } }
          );
        }
        invalidateGameStateCache();

        const bootstrapOptions: BootstrapOptions = {
          db,
          preset: TERENA_NATIVE_PRESET,
          qualification: "isolated-development",
          developmentTarget: { databaseName: db.databaseName },
          log,
        };
        await bootstrapGameWorld(bootstrapOptions);
        log("Native Terena opening bootstrap complete");

        const migrations = await runRequiredStartupMigrations(db);
        log(
          `Startup migrations complete: ran ${migrations.ranIds.length}, skipped ${migrations.skippedIds.length}`
        );

        await enableMaintenanceMode(db, {
          reason:
            "Native Terena reset complete. Review the fresh world, then turn maintenance off to open it.",
          enabledBy: options.adminUsername,
        });
        invalidateGameStateCache();

        const finalState = await gameStateCollection(db).findOne(
          { _id: "current" },
          {
            projection: {
              preset: 1,
              currentTurn: 1,
              currentYear: 1,
              startingYear: 1,
              isActive: 1,
              nextScheduledTurn: 1,
              developmentInitialization: 1,
            },
          }
        );
        const stateView: TerenaFinalStateView | null = finalState
          ? {
              preset: finalState.preset ?? null,
              currentTurn:
                typeof finalState.currentTurn === "number" ? finalState.currentTurn : null,
              currentYear:
                typeof finalState.currentYear === "number" ? finalState.currentYear : null,
              startingYear:
                typeof finalState.startingYear === "number" ? finalState.startingYear : null,
              isActive: finalState.isActive === true,
              nextScheduledTurn:
                typeof finalState.nextScheduledTurn === "number"
                  ? finalState.nextScheduledTurn
                  : null,
              developmentPreset: finalState.developmentInitialization?.preset ?? null,
            }
          : null;
        const problems = terenaResetFinalStateProblems(stateView);
        if (problems.length > 0) {
          throw new Error(`Native reset verification failed: ${problems.join(" ")}`);
        }

        const [users, admins, characters, npps, officials, elections, bills, listed] =
          await Promise.all([
            usersCollection(db).countDocuments(),
            usersCollection(db).countDocuments(USABLE_ADMIN_FILTER),
            charactersCollection(db).countDocuments(),
            nppsCollection(db).countDocuments(),
            electedOfficialsCollection(db).countDocuments(),
            electionsCollection(db).countDocuments(),
            billsCollection(db).countDocuments(),
            db.listCollections({}, { nameOnly: true }).toArray(),
          ]);
        const counts = {
          collections: listed.filter((entry) => !entry.name.startsWith("system.")).length,
          users,
          usableAdministrators: admins,
          characters,
          npps,
          electedOfficials: officials,
          elections,
          bills,
        };
        await createAdminLog(
          {
            category: "system",
            action: "terena_native_reset",
            username: db.databaseName,
            adminUsername: options.adminUsername,
            details: `Initialized native Terena 2028 world from verified backup ${backupId}. Retained player accounts: ${options.retainPlayerAccounts}. ${counts.npps} NPPs, ${counts.electedOfficials} officials, ${counts.elections} elections.`,
          },
          db
        );
        return {
          status: 200,
          body: {
            success: true,
            databaseName: db.databaseName,
            preset: TERENA_NATIVE_PRESET,
            backupId,
            retainedPlayerAccounts: options.retainPlayerAccounts,
            counts,
            gameState: { currentTurn: 1, currentYear: 2028, isActive: false },
            migrationRuns: migrations.ranIds.length,
            logs,
            message:
              "Native Terena world initialized at Turn 1, January 2028. The world is paused and maintenance remains on until you review it.",
          },
        };
      },
      undefined,
      undefined,
      { touchState: false }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logs.push(`Reset failed: ${message}`);
    await createAdminLog(
      {
        category: "system",
        action: "terena_native_reset",
        username: db.databaseName,
        adminUsername: options.adminUsername,
        details: `Native Terena reset failed after backup ${backupId}: ${message}`,
      },
      db
    ).catch(() => {});
    return {
      status: 500,
      body: {
        error: `Native reset failed: ${message}. Maintenance mode stays on; restore the verified backup before retrying.`,
        backupId,
        logs,
      },
    };
  }
}
