/**
 * Native provincial assemblies are composed of one seated delegate per existing
 * provincial party organization, drawn from that province's actual party members.
 * The organization's canonical units provide the delegate's voting weight.
 */
export interface TerenaProvincialDelegate {
  organizationId: string;
  partyId: string;
  identity: string | null;
  nppId: string | null;
  weight: number;
}

export interface TerenaProvincialAssembly {
  provinceId: string;
  delegates: TerenaProvincialDelegate[];
  seats: number;
  quorum: number;
}

export interface TerenaProvincialDelegateBallot {
  provinceId: string;
  organizationId: string;
  identity: string;
  partyId: string;
  weight: number;
  vote: "for" | "against" | "abstain";
  castTurn: number;
}

export function buildTerenaProvincialAssemblies(input: {
  provinceIds: readonly string[];
  organizations: readonly {
    _id: string;
    stateId: string;
    partyId: string;
    organizationUnits: number;
  }[];
  npps: readonly { id: string; party: string; homeState?: string | null }[];
}): TerenaProvincialAssembly[] {
  const provinces = [...input.provinceIds];
  if (new Set(provinces).size !== provinces.length || !provinces.length)
    throw new Error("Provincial assemblies require distinct canonical provinces");
  const seenOrgs = new Set(input.organizations.map((row) => row._id));
  if (seenOrgs.size !== input.organizations.length)
    throw new Error("Provincial organizations must be distinct");
  const members = [...input.npps].sort((a, b) => a.id.localeCompare(b.id));
  return provinces.map((provinceId) => {
    const organizations = input.organizations
      .filter((row) => row.stateId === provinceId)
      .sort((a, b) => a.partyId.localeCompare(b.partyId));
    const delegates = organizations.map((organization) => {
      const person = members.find(
        (row) => row.homeState === provinceId && row.party === organization.partyId
      );
      const weight =
        Number.isFinite(organization.organizationUnits) && organization.organizationUnits > 0
          ? organization.organizationUnits
          : 0;
      return {
        organizationId: organization._id,
        partyId: organization.partyId,
        identity: person && weight > 0 ? `npp:${person.id}` : null,
        nppId: person && weight > 0 ? person.id : null,
        weight,
      };
    });
    const seats = delegates.filter((row) => row.identity !== null).length;
    return {
      provinceId,
      delegates,
      seats,
      quorum: seats > 0 ? Math.floor(seats / 2) + 1 : 0,
    };
  });
}

export function terenaProvincialAssemblyOutcome(
  assembly: TerenaProvincialAssembly,
  ballots: readonly TerenaProvincialDelegateBallot[],
  provinceId: string
): {
  quorumMet: boolean;
  yesWeight: number;
  noWeight: number;
  abstainWeight: number;
  approved: boolean;
} {
  const delegates = new Map(
    assembly.delegates
      .filter((row) => row.identity !== null)
      .map((row) => [`${row.organizationId}:${row.identity}`, row] as const)
  );
  const seen = new Set<string>();
  let yesWeight = 0;
  let noWeight = 0;
  let abstainWeight = 0;
  let cast = 0;
  for (const ballot of ballots) {
    if (ballot.provinceId !== provinceId)
      throw new Error("Provincial ballot belongs to another assembly");
    const delegate = delegates.get(`${ballot.organizationId}:${ballot.identity}`);
    if (!delegate || delegate.partyId !== ballot.partyId || delegate.weight !== ballot.weight)
      throw new Error("Provincial ballot does not match a seated delegate");
    const key = `${ballot.organizationId}:${ballot.identity}`;
    if (seen.has(key)) throw new Error("Duplicate provincial delegate ballot");
    seen.add(key);
    cast += 1;
    if (ballot.vote === "for") yesWeight += ballot.weight;
    else if (ballot.vote === "against") noWeight += ballot.weight;
    else abstainWeight += ballot.weight;
  }
  const quorumMet = assembly.quorum > 0 && cast >= assembly.quorum;
  return {
    quorumMet,
    yesWeight,
    noWeight,
    abstainWeight,
    approved: quorumMet && yesWeight > noWeight && yesWeight > 0,
  };
}

/**
 * Fill vacant provincial party offices from actual resident party members.
 * No officer is invented when a province has no member of that party.
 */
export function terenaProvincialOfficerAssignments(input: {
  organizations: readonly {
    _id: string;
    stateId: string;
    partyId: string;
    chairId?: string | null;
    viceChairId?: string | null;
  }[];
  npps: readonly { id: string; party: string; homeState?: string | null }[];
}): {
  organizationId: string;
  chairId?: string;
  viceChairId?: string;
}[] {
  const members = [...input.npps].sort((a, b) => a.id.localeCompare(b.id));
  const assignments: { organizationId: string; chairId?: string; viceChairId?: string }[] = [];
  for (const organization of input.organizations) {
    const eligible = members
      .filter((row) => row.homeState === organization.stateId && row.party === organization.partyId)
      .map((row) => row.id);
    const update: { organizationId: string; chairId?: string; viceChairId?: string } = {
      organizationId: organization._id,
    };
    if (!organization.chairId && eligible[0]) update.chairId = eligible[0];
    const chairTaken = organization.chairId ?? update.chairId;
    const viceCandidate = eligible.find((id) => id !== chairTaken);
    if (!organization.viceChairId && viceCandidate) update.viceChairId = viceCandidate;
    if (update.chairId || update.viceChairId) assignments.push(update);
  }
  return assignments;
}
