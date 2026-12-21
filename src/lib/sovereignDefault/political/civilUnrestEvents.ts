import { afterCommit } from "@/lib/db/sessionDb";
/**
 * Post-resolution public reaction notices.
 *
 * The resolution paths apply a persisted public-trust reduction in every
 * region. Reports describe that observed decision and trust change. They do
 * not claim arrests, bank runs, strikes or other incidents unless a separate
 * native system actually records them.
 */

import type { Db } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import type { SovereignResolutionChoice } from "@/lib/db/types/budget";
import { createSystemNewsPost } from "@/lib/news";
import { applyLegacyTrustDelta } from "@/lib/sovereignDefault/sideEffects/trustHit";

const PER_EVENT_TRUST_HIT = 2;

const EVENT_LINES_BY_PATH: Record<SovereignResolutionChoice, string[]> = {
  repudiate: [
    "The government has repudiated its sovereign debt obligations under the crisis resolution.",
    "Sovereign bondholders were not paid, and their claims remain recorded against the state.",
    "Public trust in institutions weakened in every region as the repudiation took effect.",
  ],
  monetize: [
    "The central bank has been authorised to finance sovereign obligations under the crisis resolution.",
    "Public trust in institutions weakened in every region as the monetary financing decision took effect.",
  ],
  restructure: [
    "The government has restructured sovereign debt, extending maturities and reducing the amount creditors will be paid.",
  ],
  bailout: [
    "The government has accepted an external financial rescue programme for its sovereign debt.",
  ],
};

export interface CivilUnrestResult {
  eventsEmitted: number;
}

export async function emitCivilUnrestEvents(
  db: Db,
  countryCode: CountryId,
  resolutionPath: SovereignResolutionChoice,
  rng: () => number = Math.random
): Promise<CivilUnrestResult> {
  const lines = EVENT_LINES_BY_PATH[resolutionPath] ?? [];
  const eventCount = lines.length;
  if (eventCount <= 0) return { eventsEmitted: 0 };

  // Select unique lines without replacement; the injected rng keeps tests deterministic.
  const indices = Array.from({ length: lines.length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const chosen = indices.slice(0, eventCount);

  for (const idx of chosen) {
    const content = `Sovereign debt decision (${countryCode}): ${lines[idx]}`;
    await afterCommit(db, () => createSystemNewsPost(content, "sovereign"));
  }

  // Aggregated publicTrust hit for the observed resolution, applied to every
  // region of the country through the political board's events channel.
  const totalHit = eventCount * PER_EVENT_TRUST_HIT;
  await applyLegacyTrustDelta(db, countryCode as CountryId, -totalHit);

  return { eventsEmitted: eventCount };
}
