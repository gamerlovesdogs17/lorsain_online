import type { Db } from "mongodb";
import geography from "@/lib/countries/ter/data/terena_geography.json";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import {
  openTerenaProvincialMotion,
  readTerenaProvincialInstitutions,
} from "@/lib/countries/ter/provincialAssemblies";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { finite } from "./npcHostUtils";

export interface NpcProvincialLeadershipInput {
  now: Date;
  currentTurn: number;
  maxProvinces?: number;
  cooldownTurns?: number;
}

export interface NpcProvincialLeadershipResult {
  provincesConsidered: number;
  leadershipMotionsOpened: number;
  skipped: number;
}

/** Let seated NPC provincial delegates move to elect a presiding officer. */
export async function processNpcProvincialLeadership(
  db: Db,
  input: NpcProvincialLeadershipInput
): Promise<NpcProvincialLeadershipResult> {
  const result: NpcProvincialLeadershipResult = {
    provincesConsidered: 0,
    leadershipMotionsOpened: 0,
    skipped: 0,
  };
  if (
    !Number.isFinite(input.now.getTime()) ||
    !Number.isSafeInteger(input.currentTurn) ||
    input.currentTurn < 1
  )
    return result;
  const maxProvinces = Math.max(1, Math.min(Math.floor(finite(input.maxProvinces, 8)), 30));
  const cooldownTurns = Math.max(1, Math.min(Math.floor(finite(input.cooldownTurns, 24)), 100));
  const [{ assemblies, motions }, state] = await Promise.all([
    readTerenaProvincialInstitutions(db),
    gameStateCollection(db).findOne({ _id: "current" }, { projection: { startingYear: 1 } }),
  ]);
  const date = terenaCivilDateAtTurn(input.currentTurn, state?.startingYear ?? 2028);
  let opened = 0;
  for (const assembly of assemblies) {
    if (opened >= maxProvinces) break;
    result.provincesConsidered += 1;
    const officer = assembly.presidingOfficer;
    if (!officer || officer.basis !== "senior_delegate" || !officer.nppId) {
      result.skipped += 1;
      continue;
    }
    const provinceMotions = motions.filter((motion) => motion.provinceId === assembly.provinceId);
    if (
      provinceMotions.some((motion) => motion.kind === "leadership" && motion.status === "open")
    ) {
      result.skipped += 1;
      continue;
    }
    if (
      provinceMotions.some(
        (motion) =>
          motion.kind === "leadership" &&
          motion.status === "rejected" &&
          typeof motion.resolvedTurn === "number" &&
          input.currentTurn - motion.resolvedTurn < cooldownTurns
      )
    ) {
      result.skipped += 1;
      continue;
    }
    const sponsor =
      assembly.delegates.find(
        (delegate) =>
          delegate.identity !== null &&
          delegate.nppId !== null &&
          delegate.identity !== officer.identity
      ) ?? assembly.delegates.find((delegate) => delegate.identity === officer.identity);
    if (!sponsor?.identity) {
      result.skipped += 1;
      continue;
    }
    const provinceName =
      geography.provinces.find((province) => province.id === assembly.provinceId)?.name ??
      assembly.provinceId;
    const motion = await openTerenaProvincialMotion(db, {
      provinceId: assembly.provinceId,
      title: `${provinceName} presiding officer`,
      subject: `Election of the presiding delegate for ${provinceName}`,
      kind: "leadership",
      sponsorIdentity: sponsor.identity,
      candidateIdentity: officer.identity,
      closesTurn: input.currentTurn + 1,
      turn: input.currentTurn,
      date,
      now: input.now,
    });
    if (motion.ok) {
      opened += 1;
      result.leadershipMotionsOpened += 1;
    } else {
      result.skipped += 1;
    }
  }
  return result;
}
