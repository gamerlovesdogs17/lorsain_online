import { connectDb, closeDb } from "../utils/db";
import { assertSeedContractForReset } from "@/lib/admin/resetPreflight";
import {
  bootstrapGameWorld,
  stampInitialGameClock,
  type BootstrapMode,
} from "@/lib/admin/bootstrapGameWorld";
import { initializeGameState } from "@/lib/turnSystem";
import { DEFAULT_SEED_PRESET } from "@/lib/constants/seedPreset";
import { assertSeedContract } from "@/lib/seeds/contract/checkSeedContract";
import {
  developmentBootstrapTarget,
  developmentBootstrapUri,
  type DevelopmentBootstrapTarget,
} from "./developmentBootstrapCli";

function hasFlag(flag: string) {
  return process.argv.includes(flag);
}

function getMode(): BootstrapMode {
  const arg = process.argv.find((value) => value.startsWith("--mode="));
  return arg?.split("=")[1] === "vacant" ? "vacant" : "historical";
}

function getPreset() {
  const arg = process.argv.find((value) => value.startsWith("--preset="));
  return arg?.split("=")[1] ?? DEFAULT_SEED_PRESET;
}

export async function runBootstrap(
  options: {
    db?: Awaited<ReturnType<typeof connectDb>>;
    mode?: BootstrapMode;
    preset?: string;
    skipRegionalCouncil?: boolean;
    resetReference?: boolean;
    log?: (msg: string) => void;
  } & Partial<DevelopmentBootstrapTarget> = {}
) {
  // A preset with missing, copied or out-of-scale seed data never starts.
  if (options.qualification === "isolated-development")
    assertSeedContract(options.preset ?? DEFAULT_SEED_PRESET, options.qualification);
  else assertSeedContractForReset(options.preset ?? DEFAULT_SEED_PRESET);
  const externalDb = options.db;
  let developmentUri: string | undefined;
  if (options.qualification === "isolated-development") {
    developmentUri = developmentBootstrapUri(options.developmentTarget?.databaseName ?? "");
    if (!externalDb) {
      process.env.MONGODB_URI = developmentUri;
      process.env.MONGODB_DB = options.developmentTarget!.databaseName;
      process.env.MONGO_DB_NAME = options.developmentTarget!.databaseName;
      process.env.DISABLE_DEV_BACKGROUND = "1";
      process.env.CRON_OWNER = "none";
    }
  }
  const db =
    externalDb ?? (await connectDb(options.developmentTarget?.databaseName, developmentUri));

  try {
    if (options.qualification === "isolated-development")
      return await bootstrapGameWorld({ ...options, db });
    // Only stamp the clock on a genuinely fresh world. bootstrapGameWorld()
    // is also legitimately called to re-seed reference data on an EXISTING,
    // already-running world (resetReference re-seeds without resetting) —
    // unconditionally stamping there would reset that world's currentYear
    // back to the preset's starting year, which would be destructive, not a
    // fix. Mirrors the same "alreadyBootstrapped" check scripts/sim/runWorld.ts
    // uses. Order matters: this must run BEFORE bootstrapGameWorld(), since
    // bootstrapGameWorld's own internal initializeGameState() call is
    // idempotent and inherits whatever gameState already exists at call
    // time — including the elections it spawns internally. See
    // stampInitialGameClock's doc comment in bootstrapGameWorld.ts for the
    // full story (found running the headless sim harness against a non-2019
    // preset for real).
    const officialsCount = await db.collection("electedOfficials").countDocuments();
    const nppsCount = await db.collection("npps").countDocuments({ retiredAt: null });
    if (officialsCount === 0 && nppsCount === 0) {
      const preset = options.preset ?? DEFAULT_SEED_PRESET;
      await initializeGameState();
      await stampInitialGameClock(db, preset);
    }

    return await bootstrapGameWorld({
      db,
      mode: options.mode,
      preset: options.preset,
      skipRegionalCouncil: options.skipRegionalCouncil,
      resetReference: options.resetReference,
      log: options.log,
    });
  } finally {
    if (!externalDb) {
      await closeDb();
    }
  }
}

async function main() {
  try {
    const development = developmentBootstrapTarget(process.argv.slice(2));
    await runBootstrap({
      ...development,
      mode: getMode(),
      preset: getPreset(),
      skipRegionalCouncil: hasFlag("--skip-regional-council"),
      resetReference: hasFlag("--reset-reference"),
      log: console.log,
    });
  } finally {
    // Runtime initialization owns a separate pool from the CLI connection.
    const pendingClient = global._mongoClientPromise;
    if (pendingClient) {
      global._mongoClientPromise = undefined;
      const client = await pendingClient.catch(() => null);
      await client?.close();
    }
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Full bootstrap failed:", error);
    process.exit(1);
  });
}
