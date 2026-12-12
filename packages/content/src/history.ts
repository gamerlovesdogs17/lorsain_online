/**
 * Canonical political history packs  -  reference only.
 * Historical candidates are not live roster NPCs.
 */
import administrationsJson from "../terena/terena_presidential_administrations.json" with { type: "json" };
import terenaTimelineJson from "../terena/terena_history_timeline.json" with { type: "json" };
import worldTimelineJson from "../world/world_history_timeline.json" with { type: "json" };
import institutionsJson from "../world/world_institutions.json" with { type: "json" };
import eligibilityJson from "../terena/terena_presidential_eligibility.json" with { type: "json" };
import historicalCandidatesJson from "../terena/terena_historical_candidates_2026.json" with { type: "json" };

export type PresidentialAdministration = {
  id: string;
  presidentPersonId: string;
  presidentName: string;
  partyId: string | null;
  elected: string | null;
  termStart: string;
  termEnd: string | null;
};

export type TimelineEvent = {
  year: number;
  title: string;
  scope?: string;
  importance?: string | number;
  summary?: string;
};

export type WorldInstitution = {
  id: string;
  name: string;
  type: string;
  founded?: number | string;
  memberCountryIds?: string[];
};

export type HistoricalCandidate = {
  id: string;
  name: string;
  partyId: string | null;
  factionId: string | null;
  constituencyId: string | null;
  background?: string;
  status?: string;
};

type RawAdmin = {
  id: string;
  president_person_id?: string;
  president_name?: string;
  party_id?: string | null;
  elected?: string | null;
  term_start?: string;
  term_end?: string | null;
};

export const PRESIDENTIAL_ADMINISTRATIONS: PresidentialAdministration[] = (
  (administrationsJson as { administrations: RawAdmin[] }).administrations ?? []
).map((a) => ({
  id: a.id,
  presidentPersonId: a.president_person_id ?? "",
  presidentName: a.president_name ?? "Unknown",
  partyId: a.party_id ?? null,
  elected: a.elected ?? null,
  termStart: a.term_start ?? "",
  termEnd: a.term_end ?? null,
}));

export const TERENA_HISTORY_TIMELINE: TimelineEvent[] = (
  (terenaTimelineJson as unknown as { timeline: TimelineEvent[] }).timeline ?? []
).map((e) => ({
  year: e.year,
  title: e.title,
  scope: e.scope,
  importance: e.importance,
  summary: (e as { summary?: string }).summary,
}));

export const WORLD_HISTORY_TIMELINE: TimelineEvent[] = (
  (worldTimelineJson as unknown as { timeline: TimelineEvent[] }).timeline ?? []
).map((e) => ({
  year: e.year,
  title: e.title,
  scope: e.scope,
  importance: e.importance,
  summary: (e as { summary?: string }).summary,
}));

export const WORLD_INSTITUTIONS: WorldInstitution[] = (
  (institutionsJson as {
    institutions: Array<{
      id: string;
      name: string;
      type: string;
      founded?: number | string;
      member_country_ids?: string[];
    }>;
  }).institutions ?? []
).map((i) => ({
  id: i.id,
  name: i.name,
  type: i.type,
  founded: i.founded,
  memberCountryIds: i.member_country_ids,
}));

export const PRESIDENTIAL_ELIGIBILITY = eligibilityJson as Record<string, unknown>;

export const HISTORICAL_CANDIDATES_2026: HistoricalCandidate[] = (
  (historicalCandidatesJson as {
    candidates: Array<{
      id: string;
      name: string;
      party_id?: string | null;
      faction_id?: string | null;
      constituency_id?: string | null;
      background?: string;
      status?: string;
    }>;
  }).candidates ?? []
).map((c) => ({
  id: c.id,
  name: c.name,
  partyId: c.party_id ?? null,
  factionId: c.faction_id ?? null,
  constituencyId: c.constituency_id ?? null,
  background: c.background,
  status: c.status,
}));
