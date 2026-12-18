import { organizationFromVoteShare } from "@/lib/parties/rules/voteShareOrganization";
import { deriveOrganizationShares } from "@/lib/parties/rules/organizationBucket";

export interface RegionalElectionInput {
  constituency_id: string;
  total_valid: string;
  candidates: readonly { id: string; party_id: string | null }[];
  ballots: readonly { rankings: readonly string[]; weight: string }[];
}

function votes(value: string) {
  if (!/^\d+(?:\/[1-9]\d*)?$/.test(value)) throw new Error("Invalid canonical vote weight");
  const [n, d = "1"] = value.split("/");
  const amount = Number(n) / Number(d);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Nonfinite canonical votes");
  return amount;
}

/** Cross-province vote allocation is a population-weighted projection, not precinct history. */
export function terenaRegionalOrganizations(input: {
  provinceIds: readonly string[];
  districts: readonly {
    id: string;
    province_population_shares: readonly { province_id: string; share: number }[];
  }[];
  elections: readonly RegionalElectionInput[];
  partyIds: Readonly<Record<string, string>>;
}) {
  if (
    new Set(input.provinceIds).size !== input.provinceIds.length ||
    new Set(Object.values(input.partyIds)).size !== Object.keys(input.partyIds).length ||
    input.partyIds.PARTY_IND !== undefined
  )
    throw new Error("Invalid native party/province identities");
  const regions = new Map(input.provinceIds.map((id) => [id, new Map<string, number>()]));
  const elections = new Map(input.elections.map((row) => [row.constituency_id, row]));
  if (
    elections.size !== input.elections.length ||
    input.districts.length !== elections.size ||
    new Set(input.districts.map((row) => row.id)).size !== elections.size
  )
    throw new Error("Incomplete constituency election coverage");
  let totalVotes = 0;
  for (const district of input.districts) {
    const election = elections.get(district.id);
    if (!election) throw new Error("Missing certified constituency");
    const candidates = new Map(
      election.candidates.map((row) => [row.id, row.party_id ?? "PARTY_IND"])
    );
    if (candidates.size !== election.candidates.length) throw new Error("Duplicate candidate");
    const shares = district.province_population_shares;
    const shareTotal = shares.reduce((sum, row) => sum + row.share, 0);
    if (
      new Set(shares.map((row) => row.province_id)).size !== shares.length ||
      Math.abs(shareTotal - 1) > shares.length * 0.5001e-6
    )
      throw new Error("Constituency province weights do not reconcile");
    const byParty = new Map<string, number>();
    for (const ballot of election.ballots) {
      const party = candidates.get(ballot.rankings[0]);
      if (!party || (party !== "PARTY_IND" && !input.partyIds[party]))
        throw new Error("First preference has no canonical membership identity");
      byParty.set(party, (byParty.get(party) ?? 0) + votes(ballot.weight));
    }
    const cast = [...byParty.values()].reduce((sum, amount) => sum + amount, 0);
    if (Math.abs(cast - votes(election.total_valid)) > 1e-6)
      throw new Error("Certified valid votes do not reconcile");
    totalVotes += cast;
    for (const share of shares) {
      const region = regions.get(share.province_id);
      if (!region || !Number.isFinite(share.share) || share.share <= 0)
        throw new Error("Invalid province allocation");
      for (const [party, amount] of byParty)
        region.set(party, (region.get(party) ?? 0) + (amount * share.share) / shareTotal);
    }
  }
  const projected = [...regions].map(([stateId, byParty]) => {
    const validVotes = [...byParty.values()].reduce((sum, amount) => sum + amount, 0);
    if (!(validVotes > 0)) throw new Error("Province has no electoral evidence");
    const registrations = Object.entries(input.partyIds).map(([canonicalId, partyId]) => ({
      id: `${stateId}_${partyId}`,
      partyId,
      registration: (100 * (byParty.get(canonicalId) ?? 0)) / validVotes,
    }));
    const organization = deriveOrganizationShares(
      registrations.map((row) => ({
        id: row.id,
        organization: organizationFromVoteShare(row.registration),
      }))
    );
    const independent = (100 * (byParty.get("PARTY_IND") ?? 0)) / validVotes;
    return {
      stateId,
      validVotes,
      independent,
      unregistered: 0,
      unaffiliatedOrganization:
        100 - organization.rows.reduce((sum, row) => sum + row.organization, 0),
      parties: registrations.map((row) => ({
        ...row,
        organization: organization.rows.find((org) => org.id === row.id)!.organization,
        organizationUnits: organization.rows.find((org) => org.id === row.id)!.organizationUnits,
      })),
    };
  });
  if (Math.abs(projected.reduce((sum, row) => sum + row.validVotes, 0) - totalVotes) > 0.01)
    throw new Error("Projected votes do not reconcile nationally");
  return projected;
}
