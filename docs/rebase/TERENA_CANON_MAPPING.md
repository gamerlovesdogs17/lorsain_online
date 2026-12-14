# Terena canon → AHD country mapping

Source: `archive/lorsain-phase10-v1:packages/content/terena/*` (content_version `0.3.1-predev`, seed `TERENA-2028-CANON-01`).

Country folder: `src/lib/countries/ter/` (canon JSON under `data/`). `CountryId` `"TER"` is registered with `status: "coming-soon"`.

## Identity

| V1 field | Value | AHD target |
| --- | --- | --- |
| `country_id` | `TER` | Proposed `CountryId` `"TER"` |
| Name | Republic of Terena | `CountryConfig.name` / display labels |
| Capital | Valen (FDV) | geography HQ / capital region |
| Population | 72,000,000 | economy / census seeds |
| World id | `W41` / svg `TERENA` | world entity manifest (later) |
| Scenario date | `2028-01-01` | era preset / game-start (AHD vacant baseline remains 2027 until Terena era lands) |
| System | Dual-Mandate Republic | closest AHD `governmentType`: `presidential` (elected executive + assembly) |

## Institutions

| Canon | Value | AHD mapping notes |
| --- | --- | --- |
| President | 5y term, limit 2, national RCV, HoS + chief executive | `officeTypes` executive + `electionSystems.headOfGovernment` / HoS; RCV may need module extension if AHD lacks exact system |
| Ordinary veto | suspensive once | legislative process / assent rules (R3) |
| Priority bills | 3 / year | executive desk rules (R3) |
| Assembly | 420 seats, 4y, STV, 48 constituencies | unicameral `legislature.lowerChamber`; STV ≈ IE-style multi-seat PR path |
| Absolute majority | 211 | coalition / confidence thresholds |
| Assumption | June 1 | calendar / term clocks |
| Effective constitution | 1971-07-01 | history / institutions metadata |

## Parties (canonical)

| ID | Name | Short | Color |
| --- | --- | --- | --- |
| `PARTY_LAB` | Labour Party | LAB | `#c94b4b` |
| `PARTY_NU` | National Union | NU | `#496f9d` |
| `PARTY_CR` | Civic Reform Party | CR | `#d2a845` |
| `PARTY_GRN` | Green Alliance | GRN | `#5e9c68` |
| `PARTY_RL` | Regional League | RL | `#8b7655` |
| `PARTY_PM` | People’s Movement | PM | `#86639a` |
| `PARTY_IND` | Independents | IND | `#777777` |

AHD party seed / NPP rosters retain upstream countries. TER membership parties (LAB/NU/CR/GRN/RL/PM) seed under `2027-default` via `terParties` + `seedTER`; IND aggregate is not seeded as a party. Do **not** delete AHD parties when adding TER.

## Geography

| Canon | Count / notes | AHD target |
| --- | --- | --- |
| Provinces | 20 + FDV (Federal District of Valen) | `regions` / adjacency maps |
| Constituencies | 48 (STV) | election geography |
| Cities | 18 (capital Valen) | city tables / HQ |
| GeoJSON | `terena_provinces.geojson`, `terena_constituencies.geojson` | map paths / SVG pipeline |

Province ids: `FDV`, `P01`…`P20` (Solenne … Shuma). UI must prefer display names over ids.

## Economy / society (pack files)

| File | Role |
| --- | --- |
| `terena_economy_2028.json` | R4 monetary / sector baselines |
| `terena_voter_blocs_2028.json` | electoral sociology |
| `terena_issues.json` | issue / stance registry |
| `terena_organizations.json` | corps / unions / NGOs bridge |
| `terena_starting_figures.json` | opening cast |
| `terena_election_assembly_2026.json` | prior assembly result (large) |
| `terena_historical_candidates_2026.json` | prior candidates |

## Time model (V1 world-config)

V1 used 1 processing tick / active real hour, 24 ticks → 1 in-game month; presidential 5y / assembly 4y. AHD turn worker remains authoritative for R1–R2; pace Terena calendars in R3 without stripping AHD turn infrastructure.

## Registration plan (R2+)

1. **Staging:** ~~canon JSON under `src/lib/countries/ter/data/` + this map + draft identity/institutionsFacts.~~
2. **Wire `CountryId` `"TER"`:** ~~done across exhaustive registries (countriesCoreTables, countriesTables, identity, currency `TRN`, military, continents, display codes/labels, runtime seed, alignment roster, client configs, map registry, etc.). All upstream AHD countries retained. Status `coming-soon`.~~
3. **Folder modules:** ~~identity, institutions, institutionsFacts, elections, economy, geography, geographyFacts, eras, index (mirror BLR/NEN).~~
4. **Era / parties (vacant 2027):** ~~TER on `2027-default` era roster as `background`; `terParties` + `seedTER` (provinces + parties).~~ Dedicated `2028-default` shipping preset still deferred.
5. **Branding:** ~~`SITE_BRAND` + en auth copy → Lorsain.~~ Remaining: hardcoded `| A House Divided` titles, de locale, theme chrome.

## Remaining for full playability

- Exact Dual-Mandate / STV / national RCV / suspensive-veto rules (R3); electionSystems currently use closest AHD methods (`pr_hareQuota` / `fptp`).
- NPP rosters / statePartyOrg; promote TER from background to player when ready; optional `2028-default` preset.
- Full cabinet roster (currently econ-country stub seats); census / metric bundles; GeoJSON map pipeline.
- TRN forex / monetary calibration (R4); world entity W41 / SVG TERENA.

## Non-goals this wave

- No production deploy, Discord, or master promotion.
- No deletion of upstream US/UK/IE/… modules.
