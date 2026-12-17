# Terena canon → AHD country mapping

## Current checkpoint: native isolated development initialization

Native development initialization now consumes existing country-owned data through bootstrapGameWorld with explicit development qualification. The full certified roster is compiled before writes through its existing asynchronous loader. Canonical source bytes and approved hash checks are preserved. The native registry contains only TER, with other country rows marked absent. See MASTER_PLAN.md for the authoritative readiness stages and evidence/terena-native-bootstrap-20261216.json for persisted opening receipts. Production shipping, full processing and player admission remain blocked.

---

## Current checkpoint: native electorate and closed development world foundation

This section supersedes historical checkpoints below. Starting remote `bb1f34a5f2359aec486d54b5e1bdea719ba8d94e`; native host/provider implementation `72e4d8afe44eef094c6457c3df4fc354a643c833`; labor aggregation correction `3535de04022ac0a6a62183c5353cf8016c3ee314`. Both were published and independently verified on `rebase/ahd-integration`. No reset, recovery archive, force push or local Git metadata change was used. Issue #3 and R2-R6 remain open.

The native electorate now consumes the existing provisional age/education/income/urbanization census marginals. Electoral turnout and bucket positions are separately authored provisional assumptions, version TER-2028-ELECTORATE-1. They do not redefine canonical population or derive demographic identity from party preferences. Original political-bloc source files and approved hash guards remain unchanged.

Age eligibility projects from persisted native cohorts using the native world/country voting-age rule. Working ages remain [18,65); voters include older adults and exclude children. Opening age-eligible total is 56,785,714; this does not establish citizenship, residency or legal candidate eligibility. The opening fictional model is held for later live years until another authored anchor exists, while existing native overlays remain applicable. It is never back-projected into historical AHD worlds.

Preserved constitutional behavior: October regular presidential voting, January 20 assumption, five-year elected term, native term limits, Cabinet continuity, retained offices during campaigning and incompatible-office vacation at assumption. Assembly STV/June transition, succession and other constitutional responsibilities remain incomplete.

The first complete native Terena turn remains unachieved. Native preflight still rejects the deliberately unshipped preset. Ordinary admission and economy preview remain closed. Existing QA and the paused turn-15 fallback were not reset or advanced. See MASTER_PLAN.md for the authoritative current readiness matrix.

---

## Current checkpoint: native Speaker agenda and annual priority business

This section supersedes historical checkpoints below. Starting remote `e8ccbb23adc7faaab99385f641a874c1c442a55c`; implementation published at `f5927d7192e9b68980f596e7c9026947b9cd4f23` on `rebase/ahd-integration`. No reset, archive reapplication, local Git metadata modification or force push. The 2028 draft remains unshipped, ordinary admission closed, issue #3 and R2-R6 open.

Article IV Speaker scheduling now maps to the native pending-floor gate and bill-opening command; the same canonical Speaker retains the existing Assembly mandate. Article III's three-priority-bill annual limit maps to optional native bill metadata and the native fictional calendar year. This ordering preserves normal voting, reconsideration and assent; it creates no extra veto or invented scheduling deadline.

Article XII requires at least 280 of 420 Assembly members and 13 of 21 provincial ratifications. No presidential signature or veto applies. That amendment host remains missing; ordinary bill support does not satisfy it. The January 20 presidential and June 1 Assembly assumption dates remain distinct. MASTER_PLAN.md contains the authoritative current implementation/dependency matrix.

---

Source: `archive/lorsain-phase10-v1:packages/content/terena/*` (content_version `0.3.1-predev`, seed `TERENA-2028-CANON-01`).

Country folder: `src/lib/countries/ter/` (canon JSON under `data/`). `CountryId` `"TER"` is registered with `status: "coming-soon"`.

## Identity

| V1 field      | Value                 | AHD target                                                                        |
| ------------- | --------------------- | --------------------------------------------------------------------------------- |
| `country_id`  | `TER`                 | Proposed `CountryId` `"TER"`                                                      |
| Name          | Republic of Terena    | `CountryConfig.name` / display labels                                             |
| Capital       | Valen (FDV)           | geography HQ / capital region                                                     |
| Population    | 72,000,000            | economy / census seeds                                                            |
| World id      | `W41` / svg `TERENA`  | world entity manifest (later)                                                     |
| Scenario date | `2028-01-01`          | era preset / game-start (AHD vacant baseline remains 2027 until Terena era lands) |
| System        | Dual-Mandate Republic | closest AHD `governmentType`: `presidential` (elected executive + assembly)       |

## Institutions

| Canon                   | Value                                                 | AHD mapping notes                                                                                                           |
| ----------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| President               | 5y term, limit 2, national RCV, HoS + chief executive | `officeTypes` executive + `electionSystems.headOfGovernment` / HoS; RCV may need module extension if AHD lacks exact system |
| Ordinary veto           | suspensive once                                       | legislative process / assent rules (R3)                                                                                     |
| Priority bills          | 3 / year                                              | executive desk rules (R3)                                                                                                   |
| Assembly                | 420 seats, 4y, STV, 48 constituencies                 | unicameral `legislature.lowerChamber`; STV ≈ IE-style multi-seat PR path                                                    |
| Absolute majority       | 211                                                   | coalition / confidence thresholds                                                                                           |
| Assembly assumption     | June 1                                                | calendar / term clocks                                                                                                      |
| Presidential assumption | January 20 following the October election             | Country-owned constitutional calendar; independent Assembly mandate                                                         |
| Effective constitution  | 1971-07-01                                            | history / institutions metadata                                                                                             |

## Parties (canonical)

| ID          | Name               | Short | Color     |
| ----------- | ------------------ | ----- | --------- |
| `PARTY_LAB` | Labour Party       | LAB   | `#c94b4b` |
| `PARTY_NU`  | National Union     | NU    | `#496f9d` |
| `PARTY_CR`  | Civic Reform Party | CR    | `#d2a845` |
| `PARTY_GRN` | Green Alliance     | GRN   | `#5e9c68` |
| `PARTY_RL`  | Regional League    | RL    | `#8b7655` |
| `PARTY_PM`  | People’s Movement  | PM    | `#86639a` |
| `PARTY_IND` | Independents       | IND   | `#777777` |

AHD party seed / NPP rosters retain upstream countries. TER membership parties (LAB/NU/CR/GRN/RL/PM) seed only as draft `2028-default` country content via `terParties` + `seedTER`; IND aggregate is not seeded as a party. Do **not** delete AHD parties when adding TER.

## Geography

| Canon          | Count / notes                                               | AHD target                 |
| -------------- | ----------------------------------------------------------- | -------------------------- |
| Provinces      | 20 + FDV (Federal District of Valen)                        | `regions` / adjacency maps |
| Constituencies | 48 (STV)                                                    | election geography         |
| Cities         | 18 (capital Valen)                                          | city tables / HQ           |
| GeoJSON        | `terena_provinces.geojson`, `terena_constituencies.geojson` | map paths / SVG pipeline   |

Province ids: `FDV`, `P01`…`P20` (Solenne … Shuma). UI must prefer display names over ids.

## Economy / society (pack files)

| File                                     | Role                           |
| ---------------------------------------- | ------------------------------ |
| `terena_economy_2028.json`               | R4 monetary / sector baselines |
| `terena_voter_blocs_2028.json`           | electoral sociology            |
| `terena_issues.json`                     | issue / stance registry        |
| `terena_organizations.json`              | corps / unions / NGOs bridge   |
| `terena_starting_figures.json`           | opening cast                   |
| `terena_election_assembly_2026.json`     | prior assembly result (large)  |
| `terena_historical_candidates_2026.json` | prior candidates               |

## Time model (V1 world-config)

V1 used 1 processing tick / active real hour, 24 ticks → 1 in-game month; presidential 5y / assembly 4y. AHD turn worker remains authoritative for R1–R2; pace Terena calendars in R3 without stripping AHD turn infrastructure.

## Registration plan (R2+)

1. **Staging:** ~~canon JSON under `src/lib/countries/ter/data/` + this map + draft identity/institutionsFacts.~~
2. **Wire `CountryId` `"TER"`:** ~~done across exhaustive registries (countriesCoreTables, countriesTables, identity, currency `TRN`, military, continents, display codes/labels, runtime seed, alignment roster, client configs, map registry, etc.). All upstream AHD countries retained. Status `coming-soon`.~~
3. **Folder modules:** ~~identity, institutions, institutionsFacts, elections, economy, geography, geographyFacts, eras, index (mirror BLR/NEN).~~
4. **Era / parties (vacant 2027):** The native 2027 fallback excludes TER. Its initial background placement lacked an authored national economy and blocked native preflight. `terParties`, `seedTER` and the region bundle now belong to draft 2028; a complete shipping preset remains deferred.
5. **Branding:** `SITE_BRAND`, English/German auth product copy, approved local product marks and install manifest are adapted. Product-title suffixes now use the shared helper. Upstream art isolation, marketing copy and theme chrome remain.

## Remaining for full playability

- Exact Dual-Mandate / STV / national RCV / suspensive-veto rules (R3); electionSystems currently use closest AHD methods (`pr_hareQuota` / `fptp`).
- Complete bootstrap wiring and statePartyOrg; promote TER from background to player when ready; complete the dedicated `2028-default` shipping preset.
- Remaining canonical role mappings, cabinet censure and policy controls; census / metric bundles; live map verification and province adjacency. The native cabinet catalog and office dashboards now use the 12 canonical ministries instead of the generic economy-country roster.
- TRN forex / monetary calibration (R4); world entity W41 / SVG TERENA.

## Reference geography implementation

`src/lib/countries/ter/atlas.ts` adapts the staged geography, cities and scenario date through the portable `buildReferenceAtlas` view builder. It rejects mismatched population/seat totals and invalid province associations. `atlas.test.ts` cross-checks the derived summary against authoritative GeoJSON properties and preserves every geometry in the generated public assets.

The native `/country/ter/map` route renders separate province and constituency layers, named location selectors, cities and independently reconciled tables. `?layer=constituencies` opens the Assembly layer. Background-country access permits this registered read-only atlas while retaining the gameplay-page gates. Its reference date is January 1, 2028; it does not change the active world's clock or publish live election results.

The commodity-map registry also points at the local province geometry. The existing province adjacency table remains a placeholder, and province `houseDistricts` remain the earlier compatibility approximation. Neither is used to claim a canonical constituency seat distribution in the atlas.

Regenerate with `node scripts/rebase/build-terena-maps.mjs`; verify with `--check`. `2028-default` is registered only in `DRAFT_SEED_PRESET_IDS` with starting year 2028, outside the shipping and reset contracts.

## Non-goals this wave

- No production deploy, Discord, or master promotion.
- No deletion of upstream US/UK/IE/… modules.

## Canonical population and references

`rules/startingPopulation.ts` compiles plain canonical data into a validated opening plan. It reconciles all 420 certified mandates and seven party totals, checks the president/Speaker and 12 portfolios, and rejects invalid identities or associations. Economic/social source positions map to native units as `-5 * canonical`; ambition and loyalty map to percentages. Other source traits remain in the authoritative files rather than being invented as native mechanics.

`seedTERCanonicalPopulation` loads the large source files lazily and writes existing NPP, elected-official and cabinet collections. The shell owns deterministic ObjectIds, timestamps and native personality defaults. It requires an empty `2028-default` world at turn 0 or 1, resolves six native membership parties and uses insert-only batch writes. The resulting 530 NPPs, 421 national offices and 12 ministers survive retry without duplicate ids or overwriting changed favorability/portraits. No schema fields or player memberships are invented.

The Speaker retains the certified Assembly seat; separate parliamentary leadership, 21 governors and other pending canonical roles are explicitly returned for later native mappings. This helper is not connected to a shipping bootstrap and does not bypass reset preflight. Country seed content supports the draft, but the whole-world contract still rejects it.

Three country-scoped wiki seeds recover the overview, every constitutional clause and the economic reference tables. Each province metric is an index against reference 100, except fiscal pressure on a 0-to-1 scale; these values are not additive money totals or initialized native budgets.

The existing native STV audit reproduces 41/48 certified elected sets. `scripts/rebase/audit-terena-counting.ts` records the seven mismatches and returns an activation failure. Exact canonical ties, receipts and national RCV majority policy remain future rule work subject to the issue-first requirement.

## Native initialization requirements inspected during runtime recovery

| Requirement                 | Authoritative native source                                                                                           | Terena status / next task                                                                                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shipping and world presence | `world/eraRoster.ts`, `world/worldEntityManifest.ts`, `admin/seed/seedCountryGameStates.ts`                           | 2028 absent from shipping/entity manifest. TER absent from native 2027 fallback. Author its own presence policy; do not reopen access to hide gaps.                                                                                              |
| Starting date and clock     | `constants/turnTime.ts`, `admin/bootstrapGameWorld.ts` (`stampInitialGameClock`), `elections/cycleAnchorContext.ts`   | Draft year exists; no complete anchors or native phase wiring. Keep reference dates separate from live clock.                                                                                                                                    |
| Preflight and datasets      | `admin/resetPreflight.ts`, `seeds/contract/checkSeedContract.ts`, `seeds/contract/registry.ts`                        | 2027 accepts; 2028 rejects before writes. Preserve this guard.                                                                                                                                                                                   |
| Regions and demographics    | `seeds/contract/regionTables.ts`, `seeds/regionCensusData.ts`, `seeds/metricPresets.ts`, `seeds/populationAnchors.ts` | Direct country region seed exists; TER is not registered in these required native providers. The 2028 country bundle preserves source geography. Canonical voter blocs are not census buckets; no invented demographic conversion was activated. |
| Nominal budgets/currency    | `seeds/reference/budgets.ts`, `constants/currencies.ts`, `constants/sectorSeedEra.ts`                                 | No authored TER national budget/starting FX table. Existing regional GDP fields and economy constants are provisional, not proof of calibrated initialization. Keep source indices unchanged and label future derived values.                    |
| Country readiness           | `world/countryReadinessContract.ts`, `constants/readinessExpectations.ts`, `turn/countryPhases.ts`                    | No TER election/bill phase or diagnostics registration. Catalogs alone cannot authorize player access.                                                                                                                                           |
| Opening politics            | `countries/ter/seedCanonicalPopulation.ts`, `seeds/partySeedRegistry.ts`                                              | Native guarded seed and six party identities tested; integrate into a fully qualified bootstrap, and author party organizations/remaining role mappings.                                                                                         |
| Reset and indexes           | `admin/seed/seedManifest.ts`, `admin/seed/indexes/`, reset/bootstrap contract tests                                   | Existing collections retain native lifecycle policies. Complete per-preset field/index coverage before shipping.                                                                                                                                 |
| Ordinary player creation    | `app/create-character/`, `app/api/auth/character/`                                                                    | Retain native pathway; no TER player-opening override or direct-insert substitute.                                                                                                                                                               |

Native seed preflight inspection initially returned only `national:TER missing` for 2027. Restoring its original sixteen background countries resolves that source defect without fabricating money. Full 2028 preflight currently stops at the non-shipping preset, so the additional provider gaps above are inspected requirements, not a claim that the draft has passed a deeper hidden contract.

## Native economy and business dependency trace

The Canada and Ireland country economy modules separate representative GDP/population, cost-scale anchors, monetary policy, sectors and tax configuration. Their values are authored country content; they are not Terena defaults to copy. Terena retains its existing draft data without activating those provisional fields.

`countries/ter/economicInitialization.ts` and `rules/economicInitialization.ts` now prepare native GDP patches only from explicit nominal inputs. All 21 province identities/populations come from canonical geography. The adapter validates exact coverage, positive safe integer annual TRN amounts, a reconciled national sum and labelled provenance. It converts only units: annual TRN to million TRN for `State.gdp`, while `repEcon.gdp` stays full annual TRN. It supplies no budget, FX quote, unemployment rate, tax base or GDP allocation formula and writes nothing.

| Native dependency                  | Actual host/provider                                                                                      | Remaining Terena input or integration                                                                                                                                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regions and economic metrics       | `admin/seedCountryData.ts`, `seeds/contract/regionTables.ts`, country census/metric bundles               | Approved nominal GDP allocations; native census, labor force, metric and baseline coverage. Canonical indices cannot infer unemployment or demographic distributions.                                                                                                                           |
| Currency and central bank          | `admin/seed/seedForex.ts`, `currency/migration.ts`, `moneySupply/seed.ts`, `centralBank/seedFomcBoard.ts` | Authored quotes with explicit directions, monetary/balance-sheet baselines and preset registration; no parity assumption.                                                                                                                                                                       |
| Government and borrowing           | `seeds/reference/budgets.ts`, `admin/seed/seedBudgets.ts`, sovereign bond seed                            | Revenue/spending, debt and policy laws in consistent units; reconciled fiscal envelopes and native indexes.                                                                                                                                                                                     |
| Corporate creation and ownership   | `app/api/corporations/route.ts`, `corporations/commands/founding/foundCorporation.ts`                     | Native access and private-enterprise gates, founder/home location, wealth/frozen currency, banking policy and settlement infrastructure. TER resolves to the existing neutral generic legal form; its sovereign registry now explicitly uses that form too. No bespoke company law is invented. |
| Locations and sectors              | `admin/seed/seedStateSectorSpecializations.ts`, `corporations/commands/sectorOperations/`                 | Canonical region stocks plus approved sector/resource and operating conditions. Do not reinterpret coarse canonical sector exposure as exact native industry weights.                                                                                                                           |
| Production and markets             | `turn/corporation/fundedProducerTurn.ts`, `settleFundedProducerTurn.ts`, `market/producerMarket/`         | Native sectors/plants, prices, inputs, household demand and funded orders. Physical goods do not use the retired legacy clearing engine when funded mode is live.                                                                                                                               |
| Accounts, employment and reporting | native banking, labor/union and corporation report/stock subsystems                                       | Seed institutions and money stocks through native paths, then verify real accounts, production/reporting and progression. No separate Lorsain ledger or monthly action engine.                                                                                                                  |
| New-player progression             | `app/create-character/`, `constants/characterWealth.ts`, `onboarding/checklist.ts`                        | Native abilities, wealth, career and interests remain. Geographic labels now follow client config. TER remains closed; no direct character insertion or resource grant.                                                                                                                         |

The fourth native wiki page documents these career paths and canonical civic groups. A setting organization is not automatically a native union, a reference index is not a monetary series and the Chronicle name does not create a second event pipeline.
