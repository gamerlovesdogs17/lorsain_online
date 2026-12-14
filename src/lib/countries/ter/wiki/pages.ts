import type { WikiSeedPage } from "@/lib/seeds/wiki/types";
import geography from "../data/terena_geography.json";
import parties from "../data/terena_parties.json";
import scenario from "../data/scenario_terena_2028.json";
import constitution from "../data/terena_constitution.json";
import history from "../data/terena_history_timeline.json";
import economy from "../data/terena_economy_2028.json";
import { TER_CABINET_POSITIONS } from "../cabinet/positions";

const display = (text: string) => text.replace(/[\u2013\u2014]/g, "-");
const openingSeats: Record<string, number> = scenario.assembly.party_seats;
const partyTable = parties.parties
  .map((party) => `| ${party.name} | ${openingSeats[party.id]} |`)
  .join("\n");
const nationalIndexes = Object.entries(economy.national)
  .filter(([id]) => id.endsWith("_index"))
  .map(([id, value]) => `| ${id.replaceAll("_", " ")} | ${value} |`)
  .join("\n");
const provinceNames = new Map(geography.provinces.map((province) => [province.id, province.name]));
const provincialIndexes = economy.provinces
  .map(
    (province) =>
      `| ${provinceNames.get(province.province_id)} | ${province.conditions_index} | ${province.employment_index} | ${province.housing_index} |`
  )
  .join("\n");
const constitutionalText = constitution.document.articles
  .map(
    (article) =>
      `## Article ${article.number}: ${article.title}\n\n${article.sections.map((section) => `### ${section.title}\n\n${section.clauses.map((clause) => `${clause.number}. ${clause.text}`).join("\n\n")}`).join("\n\n")}`
  )
  .join("\n\n");

export const TER_WIKI_PAGES: readonly WikiSeedPage[] = [
  {
    slug: "terena-overview",
    title: "Republic of Terena",
    countryId: "TER",
    category: "countries",
    lastUpdated: "2026-12-14",
    description:
      "Terena geography, political organizations, opening Assembly and national institutions.",
    contentType: "reference",
    difficulty: "beginner",
    extraTags: ["terena", "lorsain"],
    content: display(`# Republic of Terena

Terena is not yet open for character creation. This reference describes its ${scenario.date} setting.

The Republic has ${geography.country.population.toLocaleString("en-US")} people, ${geography.country.provinces} provinces and the Federal District of Valen. Valen is the capital. The National Assembly has ${geography.country.assembly_seats} seats elected in ${geography.country.constituencies} constituencies. Constituencies can cross provincial boundaries.

Explore the [national atlas](/country/ter/map) or its [Assembly constituencies](/country/ter/map?layer=constituencies).

## Dual-Mandate Republic

An independently elected President and the National Assembly each hold their own democratic mandate. The President serves five years, with a two-election limit. Assembly members serve four years. The President cannot dissolve the Assembly.

Presidential elections use a national ranked-choice ballot. Assembly elections use STV. The [Constitution of Terena](/wiki/terena-constitution) sets out the powers, limits and succession rules.

## Opening Assembly

Certified election: ${scenario.assembly.election_date}. Term: ${scenario.assembly.term_start} to ${scenario.assembly.term_end}.

| Political organization | Seats |
| --- | ---: |
${partyTable}
| Total | ${Object.values(openingSeats).reduce((sum, seats) => sum + seats, 0)} |

Independents are an electoral category, not a membership party.

## Cabinet

The President appoints the ministers. The canonical ministries are:

${TER_CABINET_POSITIONS.map((seat) => `- ${seat.name}`).join("\n")}

## Historical record

${history.timeline.map((event) => `- **${event.year}:** ${event.title}`).join("\n")}

See the [January 2028 economic reference](/wiki/terena-economy-reference) for the opening conditions.
`),
  },
  {
    slug: "terena-constitution",
    title: "Constitution of Terena",
    countryId: "TER",
    category: "countries",
    lastUpdated: "2026-12-14",
    description: "The canonical constitution of the Dual-Mandate Republic, effective July 1, 1971.",
    contentType: "reference",
    difficulty: "intermediate",
    extraTags: ["terena", "constitution"],
    content: display(
      `# ${constitution.document.title}\n\nEffective: ${constitution.effective_date}.\n\n${constitution.document.preamble}\n\n${constitutionalText}\n\n[Republic of Terena](/wiki/terena-overview)`
    ),
  },
  {
    slug: "terena-economy-reference",
    title: "Terena: January 2028 economic reference",
    countryId: "TER",
    category: "countries",
    lastUpdated: "2026-12-14",
    description: "Canonical national and provincial indices, with their units and reference basis.",
    contentType: "reference",
    difficulty: "intermediate",
    extraTags: ["terena", "economy"],
    content: display(`# Terena: January 2028 economic reference

Reference date: ${economy.as_of}. ${economy.reference_note}

These are indices, not currency amounts, growth rates or percentages. An index of 100 marks the reference level. Provincial indices are not additive, and their sum is not a national total.

## National indices

| Indicator | Index |
| --- | ---: |
${nationalIndexes}

Fiscal pressure is a separate measure on a zero-to-one scale: ${economy.national.fiscal_pressure}.

## Provincial conditions

| Province or federal district | Conditions index | Employment index | Housing index |
| --- | ---: | ---: | ---: |
${provincialIndexes}

The opening reference does not specify nominal GDP, a currency exchange rate or a government revenue figure. These indices cannot establish those amounts.

[Republic of Terena](/wiki/terena-overview)
`),
  },
];
