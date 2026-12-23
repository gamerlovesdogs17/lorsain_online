import law from "../data/terena_presidential_eligibility.json";

const residenceRule =
  /^at_least_(\d+)_cumulative_years_residency_in_terena_before_election_day$/.exec(
    law.rules.residency
  );
const residenceYearsRequired = Number(residenceRule?.[1]);

export interface TerenaPresidentialFacts {
  source: string;
  birthDate: string;
  citizenship: "TER" | "other";
  residenceYearsLowerBound: number;
  attestedAsOf: string;
  nationalOfficeDisqualifications: {
    authorityId: string;
    kind: "national-office-ban" | "uncompleted-disqualifying-sentence";
    from: string;
    through?: string;
  }[];
}

function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}

export function terenaPresidentialEligibility(input: {
  facts?: TerenaPresidentialFacts;
  pollDate: string;
  asOfDate: string;
  electedTerms: number;
  activeDuties: readonly string[];
  /** Operative elected-term limit; 0 means unlimited. Defaults to canonical law. */
  electedTermLimit?: number;
  /** Operative citizenship clause; defaults to equal citizenship. */
  citizenshipGuard?: "equal_citizenship" | "duty_conditioned_citizenship";
  /** Whether the person has completed prior public office service. */
  priorPublicService?: boolean;
}) {
  const electedTermLimit = input.electedTermLimit ?? law.rules.term_limit_elected;
  if (
    !validDate(input.pollDate) ||
    !validDate(input.asOfDate) ||
    !Number.isSafeInteger(input.electedTerms) ||
    input.electedTerms < 0 ||
    !Number.isSafeInteger(electedTermLimit) ||
    electedTermLimit < 0
  )
    throw new Error(
      "Presidential eligibility requires valid native dates and elected-term accounting"
    );
  const gaps: string[] = [];
  if (
    !Number.isSafeInteger(residenceYearsRequired) ||
    residenceYearsRequired < 1 ||
    law.rules.citizenship !== "terenan_citizen"
  )
    throw new Error("The canonical presidential citizenship or residence rule is unsupported");
  if (electedTermLimit > 0 && input.electedTerms >= electedTermLimit)
    gaps.push("The elected presidential term limit is reached");
  if (
    input.citizenshipGuard === "duty_conditioned_citizenship" &&
    input.priorPublicService !== true
  )
    gaps.push("Prior public office service is required for presidential candidacy");
  if (
    law.rules.must_resign_before_candidacy_filing.some((office) =>
      input.activeDuties.includes(office)
    )
  )
    gaps.push("An incompatible judicial or military duty must end before candidacy filing");
  const facts = input.facts;
  if (!facts)
    return {
      eligible: false,
      gaps: [...gaps, "Verified individual presidential eligibility facts are missing"],
      ageOnPollDay: null,
    };
  if (!facts.source || !validDate(facts.attestedAsOf) || facts.attestedAsOf > input.asOfDate)
    gaps.push("Current provenance for the individual legal facts is required");
  let ageOnPollDay: number | null = null;
  if (!validDate(facts.birthDate) || facts.birthDate > input.pollDate)
    gaps.push("An exact valid fictional birth date is required");
  else {
    ageOnPollDay =
      Number(input.pollDate.slice(0, 4)) -
      Number(facts.birthDate.slice(0, 4)) -
      (input.pollDate.slice(5) < facts.birthDate.slice(5) ? 1 : 0);
    if (ageOnPollDay < law.rules.minimum_age) gaps.push("The minimum age on election day is unmet");
  }
  if (facts.citizenship !== "TER") gaps.push("Terenan citizenship is required");
  if (
    !Number.isSafeInteger(facts.residenceYearsLowerBound) ||
    facts.residenceYearsLowerBound < residenceYearsRequired
  )
    gaps.push(
      `${residenceYearsRequired} cumulative years of verified Terenan residence are required`
    );
  if (!Array.isArray(facts.nationalOfficeDisqualifications))
    gaps.push("The operative national-office disqualification record is missing");
  else
    for (const restriction of facts.nationalOfficeDisqualifications) {
      if (
        !restriction.authorityId ||
        !validDate(restriction.from) ||
        (restriction.through &&
          (!validDate(restriction.through) || restriction.through < restriction.from)) ||
        !["national-office-ban", "uncompleted-disqualifying-sentence"].includes(restriction.kind)
      ) {
        gaps.push("A national-office restriction lacks valid legal custody");
        continue;
      }
      if (
        [input.asOfDate, input.pollDate].some(
          (date) =>
            date >= restriction.from && (!restriction.through || date <= restriction.through)
        )
      )
        gaps.push("An operative legal national-office disqualification applies");
    }
  return { eligible: gaps.length === 0, gaps, ageOnPollDay };
}

const approvedOpeningIdentities = new Set([
  "NPC001",
  "NPC003",
  "NPC004",
  "NPC005",
  "NPC006",
  "NPC007",
  "NPC008",
  "NPC009",
  "NPC011",
  "NPC012",
  "NPC014",
  "NPC015",
  "NPC018",
  "NPC021",
  "NPC022",
  "NPC026",
  "NPC027",
  "NPC029",
]);

function identityHash(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Create verified eligibility facts for a natively generated Terenan person.
 * The exact birth date is derived deterministically from the native identity
 * and recorded birth year, then attested at identity creation.
 */
export function terenaGeneratedPresidentialFacts(input: {
  identity: string;
  birthYear: number;
  attestedAsOf: string;
}): TerenaPresidentialFacts {
  if (
    !input.identity ||
    !Number.isSafeInteger(input.birthYear) ||
    input.birthYear < 1900 ||
    input.birthYear > 2200 ||
    !validDate(input.attestedAsOf) ||
    Number(input.attestedAsOf.slice(0, 4)) < input.birthYear
  )
    throw new Error("Generated presidential facts require a native identity, birth year and date");
  const hash = identityHash(input.identity);
  const month = 1 + (hash % 12);
  const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  const day = 1 + (Math.floor(hash / 12) % daysInMonth);
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    source: `TER-GENERATED-IDENTITY:${input.identity}`,
    birthDate: `${input.birthYear}-${pad(month)}-${pad(day)}`,
    citizenship: "TER",
    residenceYearsLowerBound: 10,
    attestedAsOf: input.attestedAsOf,
    nationalOfficeDisqualifications: [],
  };
}

export function terenaOpeningPresidentialFacts(person: {
  id: string;
  birth_date: string;
}): TerenaPresidentialFacts | undefined {
  if (!approvedOpeningIdentities.has(person.id)) return undefined;
  if (!validDate(person.birth_date))
    throw new Error("Opening presidential facts require the canonical birth date");
  return {
    source: `TER-DEV-PRESIDENTIAL-FACTS-1:${person.id}`,
    birthDate: person.birth_date,
    citizenship: "TER",
    residenceYearsLowerBound: 10,
    attestedAsOf: "2028-01-01",
    nationalOfficeDisqualifications: [],
  };
}
