import pack from "../data/terena_nomination_rules.json";
import type { TerenaNominationVoter } from "./nominationRolls";

/** Parties whose approved entry requirements can be met from existing native records without invented officers. */
export const TERENA_AUTOMATIC_CONTEST_PARTIES = [
  "PARTY_LAB",
  "PARTY_NU",
  "PARTY_CR",
  "PARTY_GRN",
  "PARTY_RL",
  "PARTY_PM",
] as const;

export type TerenaAutomaticContestParty = (typeof TERENA_AUTOMATIC_CONTEST_PARTIES)[number];

const STATUS_PRIORITY: Record<string, number> = {
  frontrunner: 0,
  likely: 1,
  possible: 2,
  exploring: 3,
};

export function terenaCanonicalFigurePriority(status?: string | null) {
  return STATUS_PRIORITY[status ?? ""] ?? 4;
}

export function orderTerenaCanonicalFigures<
  T extends { id: string; party_id?: string | null; presidential_status?: string | null },
>(figures: readonly T[], canonicalPartyId: string): T[] {
  return figures
    .filter((row) => row.party_id === canonicalPartyId)
    .sort(
      (a, b) =>
        terenaCanonicalFigurePriority(a.presidential_status) -
          terenaCanonicalFigurePriority(b.presidential_status) || a.id.localeCompare(b.id)
    );
}

export function terenaCaucusEndorsementThreshold(caucusSize: number) {
  if (!Number.isSafeInteger(caucusSize) || caucusSize < 1)
    throw new Error("National Union caucus threshold requires a current native caucus");
  const fraction = pack.rules.find((row) => row.party_id === "PARTY_NU")?.entry_requirements
    .assembly_caucus_endorsement_fraction;
  if (!fraction || fraction <= 0 || fraction > 1)
    throw new Error("Canonical National Union endorsement fraction is unavailable");
  return Math.ceil(caucusSize * fraction);
}

/** Actual roll voters cast ballots; a bounded deterministic sample keeps the turn round-trip budget. */
export function selectTerenaNpcNominationVoters(
  voters: readonly TerenaNominationVoter[],
  limit = 16
): TerenaNominationVoter[] {
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error("Nomination voter sample requires a positive bound");
  const sorted = [...voters].sort((a, b) => a.identity.localeCompare(b.identity));
  if (sorted.length <= limit) return sorted;
  const delegates = sorted.filter((row) => (row.unionWeight ?? 0) > 0);
  const others = sorted.filter((row) => !((row.unionWeight ?? 0) > 0));
  const selected: TerenaNominationVoter[] = [];
  const delegateSlots = Math.min(limit, delegates.length);
  for (let i = 0; i < delegateSlots; i++)
    selected.push(delegates[Math.floor((i * delegates.length) / delegateSlots)]);
  const remaining = limit - selected.length;
  if (remaining > 0 && others.length > 0)
    for (let i = 0; i < remaining; i++)
      selected.push(others[Math.floor((i * others.length) / remaining)]);
  else if (remaining > 0)
    for (let i = 0; i < remaining; i++)
      selected.push(delegates[Math.floor((i * delegates.length) / limit)]);
  return [...new Map(selected.map((row) => [row.identity, row])).values()].sort((a, b) =>
    a.identity.localeCompare(b.identity)
  );
}
