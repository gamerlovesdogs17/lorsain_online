/**
 * Historical 2026 Assembly STV recount — genuine archived ballots + lot replay.
 * Source: packages/content/terena/terena_election_assembly_2026.json
 * Method matches original scripts/phase0b/recount_validate.ts
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assertStvResultConservation, countStvExact } from "./stv-exact";
import type { BallotGroupInput, LotArchive, Uint32Source } from "./em-types";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../content/terena");
const archivePath = join(root, "terena_election_assembly_2026.json");

function failRng(): Uint32Source {
  return {
    nextUint32(): number {
      throw new Error("unexpected lot draw during recount");
    },
  };
}

function archiveLotRng(lots: LotArchive[]): Uint32Source {
  const draws = lots.flatMap((l) => l.draws);
  let i = 0;
  return {
    nextUint32(): number {
      if (i >= draws.length) throw new Error(`archived lot draws exhausted at ${i}`);
      return draws[i++]!;
    },
  };
}

function extractLots(result: {
  steps?: Array<{ tieResolution?: { lot?: LotArchive } }>;
}): LotArchive[] {
  const lots: LotArchive[] = [];
  for (const step of result.steps ?? []) {
    if (step.tieResolution?.lot) lots.push(step.tieResolution.lot);
  }
  return lots;
}

/** Order-sensitive elected match (election order must match archive). */
function sameElectedOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function partyIdOf(raw: string | undefined): string {
  if (!raw || raw === "") return "PARTY_IND";
  return raw;
}

type Row = {
  constituency_id: string;
  seats: number;
  quota: string;
  candidates: { id: string; party_id?: string }[];
  ballots: BallotGroupInput[];
  result: {
    elected: string[];
    quota?: string;
    steps?: Array<{ tieResolution?: { lot?: LotArchive } }>;
  };
  party_seats?: Record<string, number>;
};

describe("Assembly 2026 historical recount", () => {
  const archive = JSON.parse(readFileSync(archivePath, "utf8")) as {
    constituencies: Row[];
    national_party_seats: Record<string, number>;
  };

  it("has 48 constituencies and 420 national seats", () => {
    expect(archive.constituencies).toHaveLength(48);
    const sum = Object.values(archive.national_party_seats).reduce((a, b) => a + b, 0);
    expect(sum).toBe(420);
    expect(archive.national_party_seats).toMatchObject({
      PARTY_LAB: 128,
      PARTY_NU: 110,
      PARTY_CR: 69,
      PARTY_GRN: 41,
      PARTY_RL: 35,
      PARTY_PM: 29,
      PARTY_IND: 8,
    });
  });

  it("recounts every district with exact STV and archived lot replay", () => {
    const partyTotals: Record<string, number> = {};
    const failures: string[] = [];
    let lotsUsed = 0;

    for (const row of archive.constituencies) {
      const input = {
        candidateIds: row.candidates.map((c) => c.id),
        seats: row.seats,
        ballots: row.ballots,
      };
      const archivedLots = extractLots(row.result);
      let result;
      try {
        result = countStvExact(input, {
          rng: archivedLots.length ? archiveLotRng(archivedLots) : failRng(),
        });
      } catch (e) {
        if (e instanceof Error && e.message.includes("unexpected lot")) {
          if (!archivedLots.length) {
            failures.push(`${row.constituency_id}: needed lot but archive has none`);
            continue;
          }
          lotsUsed += 1;
          result = countStvExact(input, { rng: archiveLotRng(archivedLots) });
        } else {
          failures.push(`${row.constituency_id}: ${e instanceof Error ? e.message : e}`);
          continue;
        }
      }
      if (archivedLots.length) lotsUsed += 1;

      try {
        assertStvResultConservation(result);
      } catch (e) {
        failures.push(`${row.constituency_id}: conservation ${e instanceof Error ? e.message : e}`);
      }

      if (!sameElectedOrder(result.elected, row.result.elected)) {
        failures.push(
          `${row.constituency_id}: elected [${result.elected.join(",")}] != archive [${row.result.elected.join(",")}]`,
        );
      }

      const expectedQuota = row.result.quota ?? row.quota;
      if (expectedQuota && result.quota !== expectedQuota && result.quota !== `${expectedQuota}`) {
        const norm = (s: string) => (s.includes("/") ? s : `${s}/1`);
        if (norm(result.quota) !== norm(String(expectedQuota))) {
          failures.push(`${row.constituency_id}: quota ${result.quota} != ${expectedQuota}`);
        }
      }

      const byId = Object.fromEntries(row.candidates.map((c) => [c.id, partyIdOf(c.party_id)]));
      for (const id of result.elected) {
        const p = byId[id] ?? "PARTY_IND";
        partyTotals[p] = (partyTotals[p] ?? 0) + 1;
      }
    }

    expect(failures, failures.join("\n")).toEqual([]);
    expect(Object.values(partyTotals).reduce((a, b) => a + b, 0)).toBe(420);
    expect(partyTotals).toMatchObject(archive.national_party_seats);
    expect(lotsUsed).toBeGreaterThanOrEqual(0);
  }, 120_000);
});
