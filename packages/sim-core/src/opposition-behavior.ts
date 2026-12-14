/**
 * Loyal opposition identification and vote bias — adapted from A House Divided
 * `src/lib/nppAutonomy/oppositionBehavior.ts` @ 10b65b6c.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Terena adaptation: score-space bias for `npcEvaluateProvisions` instead of
 * AHD ±100 force units; counter-agenda inverts government domain directions.
 */

import {
  computeGoverningAgenda,
  type GoverningAgenda,
  type GoverningAgendaInputs,
} from "./governing-agenda";

export type OppositionParty = {
  partyId: string;
  seats: number;
};

/** Base opposition lean against government-sponsored bills (score units). */
export const OPPOSITION_BIAS_BASE = 0.22;

const DOMAIN_ISSUE_MAP: Record<string, string[]> = {
  welfare: ["ISS_WELFARE", "ISS_HOUSING"],
  labor: ["ISS_LABOR"],
  ownership: ["ISS_OWNERSHIP"],
  climate: ["ISS_CLIMATE"],
  liberty: ["ISS_LIBERTY", "ISS_POLICING"],
  immigration: ["ISS_IMMIGRATION"],
  defense: ["ISS_DEFENSE"],
  reform: ["ISS_REFORM", "ISS_EXEC"],
  foreign: ["ISS_CONCORD", "ISS_VASKARA"],
};

/**
 * Largest non-governing party by seats. Ties break on lower party id.
 */
export function identifyOppositionParty(
  seatsByParty: Record<string, number>,
  governingPartyId: string | null,
): OppositionParty | null {
  let best: OppositionParty | null = null;
  for (const [partyId, seats] of Object.entries(seatsByParty)) {
    if (partyId === governingPartyId) continue;
    if (!(seats > 0)) continue;
    if (
      !best ||
      seats > best.seats ||
      (seats === best.seats && partyId < best.partyId)
    ) {
      best = { partyId, seats };
    }
  }
  return best;
}

/**
 * Against-force for opposition legislators on government bills.
 * Negative = lean against. Loyalty scales magnitude. Zero unless the voter is
 * in the official opposition and the bill is government-sponsored.
 */
export function computeOppositionVoteBias(params: {
  voterPartyId: string | null | undefined;
  sponsorPartyId: string | null | undefined;
  governingPartyId: string | null | undefined;
  oppositionPartyId: string | null | undefined;
  loyalty?: number;
  coordination?: number;
}): number {
  const { voterPartyId, sponsorPartyId, governingPartyId, oppositionPartyId } = params;
  if (!governingPartyId || !oppositionPartyId || !voterPartyId) return 0;
  if (voterPartyId !== oppositionPartyId) return 0;
  if (!sponsorPartyId || sponsorPartyId !== governingPartyId) return 0;
  const coordination = Math.max(0.5, Math.min(1.5, params.coordination ?? 1));
  const loyalty = Math.max(0.15, Math.min(1, params.loyalty ?? 0.55));
  return -OPPOSITION_BIAS_BASE * coordination * loyalty;
}

/**
 * Counter-agenda: opposition ideology plus inverted government priorities.
 * Not automatic "vote no" — substantive alternative priorities.
 */
export function computeOppositionAgenda(
  input: GoverningAgendaInputs & {
    governmentAgenda?: GoverningAgenda | null;
  },
): GoverningAgenda {
  const base = computeGoverningAgenda(input);
  const gov = input.governmentAgenda;
  const items = [...base.items];

  if (gov?.items?.length) {
    for (const g of gov.items) {
      if (g.direction !== "raise" && g.direction !== "lower") continue;
      const counterDir = g.direction === "raise" ? ("lower" as const) : ("raise" as const);
      const existing = items.find((i) => i.domain === g.domain);
      if (existing) {
        if (existing.direction === counterDir) {
          existing.priority = Number(
            Math.min(1, existing.priority + g.priority * 0.35).toFixed(3),
          );
        }
      } else {
        items.push({
          domain: g.domain,
          direction: counterDir,
          priority: Number((g.priority * 0.55).toFixed(3)),
        });
      }
    }
  }

  items.sort((a, b) => b.priority - a.priority || a.domain.localeCompare(b.domain));
  const top = items.slice(0, 6);
  const issueIds = [
    ...new Set(top.flatMap((it) => DOMAIN_ISSUE_MAP[it.domain] ?? [])),
  ];

  return {
    items: top,
    archetype: base.archetype === "consolidator" ? "ideologue" : base.archetype,
    computedTick: input.computedTick,
    issueIds,
  };
}
