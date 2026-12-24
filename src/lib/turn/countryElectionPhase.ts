import type { Db } from "mongodb";
import { logger } from "@/lib/observability/logger";
import type { CountryId } from "@/lib/constants/countries";
import { TurnMustStopError } from "@/lib/turn/turnMustStop";
import { withTurnValueSettlement } from "@/lib/turn/withTurnValueSettlement";
import { maybeTerminateForRecoveryDrill } from "@/lib/turn/faultInjection";

export interface CountryElectionEntry {
  name: string;
  fn: (gameNow: Date, currentTurn?: number, db?: Db) => Promise<unknown>;
  /** True when every write in fn uses the passed db and can commit with its receipt. */
  transactional?: boolean;
}

export type CountryElectionRegistry = Partial<Record<CountryId, CountryElectionEntry[]>>;

/** A family slower than this is logged so slow election turns can be attributed. */
const SLOW_FAMILY_WARN_MS = 500;
const COUNTRY_ELECTION_RECEIPT_PHASE = "country-elections";

/** Spawner entries for the countries in play, in registry order. */
export function selectCountryElectionEntries(
  registry: CountryElectionRegistry,
  inPlay: ReadonlySet<string>
): CountryElectionEntry[] {
  return Object.entries(registry)
    .filter(([id]) => inPlay.has(id))
    .flatMap(([, entries]) => entries ?? []);
}

export interface CountryElectionsResult {
  /** Spawners run this turn. */
  families: number;
  /** Spawner names that threw. */
  failed: string[];
  /** Wall time per spawner, for finding the slow families. */
  durationMs: Record<string, number>;
}

/**
 * Runs spawners inside one turn phase. Transactional families run sequentially
 * with durable receipts so a replay skips completed families. One failing
 * family does not stop the others; the phase fails after all have settled.
 */
export async function runCountryElectionEntries(
  entries: readonly CountryElectionEntry[],
  gameNow: Date,
  currentTurn: number,
  db?: Db
): Promise<CountryElectionsResult> {
  const durationMs: Record<string, number> = {};
  const failed: string[] = [];
  let mustStop: TurnMustStopError | null = null;
  let firstError: unknown = null;
  // Receipted families share one database; running their transactions one at a
  // time avoids write-conflict retries between families that touch the same
  // game state, offices and rosters. Entries without a transaction still run at once.
  let transactionTail: Promise<void> = Promise.resolve();
  const inTransactionLane = async <T>(job: () => Promise<T>): Promise<T> => {
    const previous = transactionTail;
    let release!: () => void;
    transactionTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await job();
    } finally {
      release();
    }
  };

  const recordDuration = (name: string, startedAt: number) => {
    durationMs[name] = Date.now() - startedAt;
    if (durationMs[name] >= SLOW_FAMILY_WARN_MS) {
      logger.warn("Turn", `Country election family "${name}" took ${durationMs[name]}ms`, {
        phase: "countryElections",
        family: name,
        durationMs: durationMs[name],
        turn: currentTurn,
      });
    }
  };

  await Promise.all(
    entries.map(async ({ name, fn, transactional }) => {
      const runFamily = async () => {
        const startedAt = Date.now();
        try {
          if (db && transactional && db.client) {
            await withTurnValueSettlement(
              db,
              COUNTRY_ELECTION_RECEIPT_PHASE,
              currentTurn,
              async (tx) => {
                await fn(gameNow, currentTurn, tx);
                return { family: name };
              },
              { sourceKey: `${name}:${currentTurn}` }
            );
            maybeTerminateForRecoveryDrill("countryElections", `family:${name}`);
          } else {
            await fn(gameNow, currentTurn);
            maybeTerminateForRecoveryDrill("countryElections", `family:${name}`);
          }
        } catch (error) {
          failed.push(name);
          firstError ??= error;
          if (error instanceof TurnMustStopError) mustStop ??= error;
          logger.error("Turn", `Country election family "${name}" failed`, error, {
            phase: "countryElections",
            family: name,
          });
        } finally {
          recordDuration(name, startedAt);
        }
      };
      if (db && transactional && db.client) {
        await inTransactionLane(runFamily);
      } else {
        await runFamily();
      }
    })
  );

  if (mustStop) throw mustStop;
  if (failed.length > 0) {
    const message = firstError instanceof Error ? firstError.message : String(firstError);
    throw new Error(`Country elections failed for ${failed.join(", ")}: ${message}`);
  }
  return { families: entries.length, failed, durationMs };
}
