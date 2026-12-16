/**
 * The opening political population preserves certified Assembly winners.
 * compileStartingPopulation reconciles offices against the archived election.
 */
export interface CanonFigure {
  id: string;
  name: string;
  party_id: string | null;
  home_province_id: string;
  birth_date: string;
  sex: string;
  ideology: { economic: number; social: number };
  traits: { ambition: number; partyLoyalty: number };
  roles: { type: string; constituency_id?: string; portfolio?: string }[];
  presidential_status?: string;
}
export interface CertifiedDistrict {
  constituency_id: string;
  seats: number;
  candidates: { id: string; party_id: string | null }[];
  result: { elected: string[] };
  party_seats: Record<string, number>;
}
export interface OpeningOffice {
  personId: string;
  type: "president" | "terAssembly" | "speaker";
  provinceId: string;
  constituencyId?: string;
}
export interface StartingPopulationInput {
  figures: CanonFigure[];
  districts: CertifiedDistrict[];
  provinces: string[];
  partyIds: string[];
  nationalPartySeats: Record<string, number>;
  presidentId: string;
  speakerId: string;
  ministerSeats: Record<string, string>;
}

export function compileStartingPopulation(input: StartingPopulationInput) {
  const people = new Map(input.figures.map((person) => [person.id, person]));
  if (people.size !== input.figures.length) throw new Error("Duplicate canonical person");
  const provinces = new Set(input.provinces);
  const parties = new Set(input.partyIds);
  for (const person of input.figures) {
    if (
      !provinces.has(person.home_province_id) ||
      (person.party_id && !parties.has(person.party_id))
    )
      throw new Error(`Invalid home or party for ${person.id}`);
    if (
      ![person.ideology.economic, person.ideology.social].every(
        (value) => Number.isFinite(value) && Math.abs(value) <= 1
      )
    )
      throw new Error(`Invalid canonical ideology for ${person.id}`);
    if (
      ![person.traits.ambition, person.traits.partyLoyalty].every(
        (value) => Number.isFinite(value) && value >= 0 && value <= 1
      ) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(person.birth_date)
    )
      throw new Error(`Invalid canonical biography for ${person.id}`);
  }
  const offices: OpeningOffice[] = [];
  const elected = new Set<string>();
  const partySeats: Record<string, number> = Object.fromEntries(
    input.partyIds.map((id) => [id, 0])
  );
  for (const district of input.districts) {
    if (district.result.elected.length !== district.seats)
      throw new Error(`Incomplete chamber: ${district.constituency_id}`);
    const districtParties: Record<string, number> = {};
    for (const id of district.result.elected) {
      const person = people.get(id);
      const candidate = district.candidates.find((entry) => entry.id === id);
      if (!person || !candidate || elected.has(id))
        throw new Error(`Invalid certified winner: ${id}`);
      const membership = person.roles.find((role) => role.type === "assembly_member");
      if (
        membership?.constituency_id !== district.constituency_id ||
        person.party_id !== candidate.party_id
      )
        throw new Error(`Certified mandate differs from canonical office: ${id}`);
      elected.add(id);
      const party = person.party_id ?? "PARTY_IND";
      partySeats[party] = (partySeats[party] ?? 0) + 1;
      districtParties[party] = (districtParties[party] ?? 0) + 1;
      offices.push({
        personId: id,
        type: "terAssembly",
        provinceId: person.home_province_id,
        constituencyId: district.constituency_id,
      });
    }
    if (Object.keys(district.party_seats).some((party) => !parties.has(party)))
      throw new Error("Unknown district party total");
    for (const party of input.partyIds) {
      const count = district.party_seats[party];
      if ((districtParties[party] ?? 0) !== count)
        throw new Error(`District party seats do not reconcile: ${district.constituency_id}`);
    }
  }
  if (Object.keys(input.nationalPartySeats).some((party) => !parties.has(party)))
    throw new Error("Unknown national party total");
  for (const party of input.partyIds) {
    const count = input.nationalPartySeats[party];
    if (partySeats[party] !== count)
      throw new Error(`National party seats do not reconcile: ${party}`);
  }
  const president = people.get(input.presidentId);
  if (
    input.figures.some(
      (person) =>
        person.roles.some((role) => role.type === "assembly_member") && !elected.has(person.id)
    )
  )
    throw new Error("Canonical Assembly role lacks a certified mandate");
  if (!president?.roles.some((role) => role.type === "president"))
    throw new Error("Missing canonical President");
  if (elected.has(president.id)) throw new Error("President cannot hold an Assembly mandate");
  const speaker = people.get(input.speakerId);
  if (
    !elected.has(input.speakerId) ||
    !speaker?.roles.some((role) => role.type === "assembly_speaker")
  )
    throw new Error("Speaker must hold a certified mandate");
  offices.push({
    personId: president.id,
    type: "president",
    provinceId: president.home_province_id,
  });
  const ministries = input.figures.flatMap((person) =>
    person.roles
      .filter((role) => role.type === "minister")
      .map((role) => {
        const positionId = input.ministerSeats[role.portfolio ?? ""];
        if (!positionId) throw new Error(`Unknown ministerial portfolio: ${role.portfolio}`);
        return { personId: person.id, positionId };
      })
  );
  if (
    new Set(ministries.map((seat) => seat.positionId)).size !== ministries.length ||
    ministries.length !== Object.keys(input.ministerSeats).length
  )
    throw new Error("Ministerial roster does not reconcile");
  offices.push({ personId: speaker.id, type: "speaker", provinceId: speaker.home_province_id });
  return {
    people: input.figures.map((person) => ({
      ...person,
      birthYear: Number(person.birth_date.slice(0, 4)),
      // Canon uses positive intervention/progressivism; native axes use the opposite sign.
      nativePolicies: {
        economic: -5 * person.ideology.economic,
        social: -5 * person.ideology.social,
      },
      nativePersonality: {
        ambition: 100 * person.traits.ambition,
        loyalty: 100 * person.traits.partyLoyalty,
      },
    })),
    offices,
    ministries,
    partySeats,
    assemblySeats: elected.size,
    presidentId: president.id,
    speakerId: speaker.id,
    pendingRoles: input.figures.flatMap((person) =>
      person.roles
        .filter(
          (role) =>
            !["president", "assembly_member", "minister", "assembly_speaker"].includes(role.type)
        )
        .map((role) => ({ personId: person.id, ...role }))
    ),
  };
}
