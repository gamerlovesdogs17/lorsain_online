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
  characterId?: string | null;
  weight: number;
}

export interface TerenaProvincialPresidingOfficer {
  organizationId: string;
  partyId: string;
  identity: string;
  nppId: string | null;
  characterId?: string | null;
  weight: number;
  basis: "elected" | "senior_delegate";
  electedTurn?: number;
  electedDate?: string;
}

export interface TerenaProvincialAssembly {
  provinceId: string;
  delegates: TerenaProvincialDelegate[];
  seats: number;
  quorum: number;
  presidingOfficer?: TerenaProvincialPresidingOfficer;
}

export type TerenaProvincialMotionKind =
  "priority" | "petition" | "intergovernmental_request" | "constitutional_memorial" | "leadership";

export interface TerenaProvincialMotion {
  id: string;
  provinceId: string;
  title: string;
  subject: string;
  kind: TerenaProvincialMotionKind;
  candidateIdentity?: string;
  sponsorIdentity: string | null;
  status: "open" | "adopted" | "rejected";
  openedTurn: number;
  openedDate: string;
  closesTurn: number;
  ballots: Record<string, TerenaProvincialDelegateBallot>;
  outcome?: {
    quorumMet: boolean;
    yesWeight: number;
    noWeight: number;
    abstainWeight: number;
    approved: boolean;
  };
  resolvedTurn?: number;
  resolvedDate?: string;
}

export interface TerenaProvincialPriorityRecord {
  provinceId: string;
  motionId: string;
  subject: string;
  adoptedTurn: number;
  adoptedDate: string;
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
  players?: readonly { id: string; party: string; homeState?: string | null }[];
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
      const player = [...(input.players ?? [])]
        .filter((row) => row.homeState === provinceId && row.party === organization.partyId)
        .sort((a, b) => a.id.localeCompare(b.id))[0];
      const weight =
        Number.isFinite(organization.organizationUnits) && organization.organizationUnits > 0
          ? organization.organizationUnits
          : 0;
      if (player && weight > 0)
        return {
          organizationId: organization._id,
          partyId: organization.partyId,
          identity: `player:${player.id}`,
          nppId: null,
          characterId: player.id,
          weight,
        };
      return {
        organizationId: organization._id,
        partyId: organization.partyId,
        identity: person && weight > 0 ? `npp:${person.id}` : null,
        nppId: person && weight > 0 ? person.id : null,
        characterId: null,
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
/** Provincial presiding officer is an actual seated delegate, never a national Assembly office. */
export function terenaProvincialPresidingOfficer(
  assembly: TerenaProvincialAssembly
): TerenaProvincialPresidingOfficer | null {
  const seated = assembly.delegates.filter(
    (delegate): delegate is TerenaProvincialDelegate & { identity: string } =>
      delegate.identity !== null
  );
  if (seated.length === 0) return null;
  const persisted = assembly.presidingOfficer;
  if (persisted) {
    const delegate = seated.find(
      (row) =>
        row.organizationId === persisted.organizationId && row.identity === persisted.identity
    );
    if (delegate)
      return {
        ...persisted,
        partyId: delegate.partyId,
        nppId: delegate.nppId ?? null,
        characterId: delegate.characterId ?? null,
        weight: delegate.weight,
        basis: "elected",
      };
  }
  const senior = [...seated].sort(
    (a, b) =>
      b.weight - a.weight ||
      a.partyId.localeCompare(b.partyId) ||
      a.organizationId.localeCompare(b.organizationId)
  )[0]!;
  return {
    organizationId: senior.organizationId,
    partyId: senior.partyId,
    identity: senior.identity,
    nppId: senior.nppId ?? null,
    characterId: senior.characterId ?? null,
    weight: senior.weight,
    basis: "senior_delegate",
  };
}

/** A provincial motion uses the same weighted quorum and open-ballot rules as ratification. */
export function terenaProvincialMotionOutcome(
  assembly: TerenaProvincialAssembly,
  ballots: readonly TerenaProvincialDelegateBallot[],
  provinceId: string
) {
  return terenaProvincialAssemblyOutcome(assembly, ballots, provinceId);
}

/**
 * Provincial representatives are a separate institution from National Assembly
 * members. A motion must be sponsored by one of the province's seated delegates
 * and can only exercise provincial or consultative authority.
 */
export function terenaProvincialMotionAdmissible(input: {
  assembly: TerenaProvincialAssembly;
  kind: TerenaProvincialMotionKind;
  sponsorIdentity: string | null;
  candidateIdentity?: string;
  /** Operative division of powers; national supremacy narrows provincial requests. */
  provincialCompetence?:
    "enumerated_provincial" | "concurrent_powers" | "national_supremacy" | "strong_devolution";
}): { admissible: boolean; reason?: string } {
  if (
    input.provincialCompetence === "national_supremacy" &&
    input.kind === "intergovernmental_request"
  )
    return {
      admissible: false,
      reason: "National supremacy leaves intergovernmental requests to ordinary petition.",
    };
  if (
    input.provincialCompetence === "national_supremacy" &&
    input.kind === "constitutional_memorial"
  )
    return {
      admissible: false,
      reason: "National supremacy reserves constitutional memorials to national institutions.",
    };
  if (
    input.provincialCompetence === "enumerated_provincial" &&
    (input.kind === "intergovernmental_request" || input.kind === "constitutional_memorial")
  )
    return {
      admissible: false,
      reason:
        input.kind === "intergovernmental_request"
          ? "Enumerated provincial powers do not include intergovernmental requests; use a petition."
          : "Enumerated provincial powers do not include constitutional memorials; use a petition.",
    };
  if (input.assembly.seats < 1)
    return { admissible: false, reason: "No seated provincial delegates are available." };
  const sponsor = input.sponsorIdentity
    ? input.assembly.delegates.find((row) => row.identity === input.sponsorIdentity)
    : null;
  if (!sponsor || input.sponsorIdentity === null)
    return { admissible: false, reason: "A seated provincial delegate must sponsor the motion." };
  if (input.kind === "leadership") {
    const candidate = input.assembly.delegates.find(
      (row) => row.identity === input.candidateIdentity && row.identity !== null
    );
    if (!candidate)
      return {
        admissible: false,
        reason: "A provincial leadership motion requires a seated delegate candidate.",
      };
  }
  return { admissible: true };
}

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
