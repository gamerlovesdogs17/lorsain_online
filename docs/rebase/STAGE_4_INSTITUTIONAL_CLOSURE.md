# Stage 4.2: Institutional closure and atlas improvements

Branch: `rebase/ahd-integration`. Base committed checkpoints include `c5c74c998` (connected district geography), `59b9bfca4` and `ec5a94af8` (Assembly lifecycle fixes), `4ccca5825` (shared map navigation, labels, district economy), `513567985` (NPC refinement, faction-chair eligibility, judicial invalidation marker), `ab76bc767` (economy colour scale and Assembly roster map width) and `bf2dadb76` (batched Assembly tally and NPC commitment writes, shared country-id helper outside country folders, refreshed geography provenance hash). Commit `e4e0720c3` resolves the independent audit findings: priority map labels are ranked and suppressed on collision, the economy colour scale has one shared owner, pure NPC fallback rules have direct tests, caucus chair eligibility lives in the country-neutral party layer with route and resolver tests, and dead fallback code is removed. No preserved world was reset, no database was dropped, no deploy or master promotion happened, and the separate T97 fiscal blocker was not touched.

## 1. Connected district geography

The 48 Terena Assembly districts are generated from one shared lattice over the 21 provinces by `scripts/rebase/build-terena-maps.mjs`. Each district grows from community seeds and paired border gateways, so each district has one connected mainland territory, cross-region districts join across real shared provincial borders, and no district contains a disconnected mainland fragment. Offshore islands remain allowed as separate polygons. The generator validates coverage, overlaps, population, seats and connectivity before writing `src/lib/countries/ter/data/terena_constituencies.geojson` and `public/maps/ter-constituencies.json`. `geographyFacts.ts` carries the asset version. See [GEOGRAPHIC_TOPOLOGY.md](GEOGRAPHIC_TOPOLOGY.md).

Verification: `src/lib/countries/ter/constituencyGeography.test.ts` passed, covering 48 districts, 21 provinces, 420 seats, 72,000,000 population, no gaps or overlaps, proportional province shares, contiguous inhabited land and shared-border joins for cross-region districts. The map browser inspection loaded the regenerated asset on `/atlas` and `/country/ter/map`.

## 2. Shared map navigation, labels and district Economy layer

`src/lib/maps/mapViewport.ts`, `src/lib/maps/mapLabels.ts`, `src/components/maps/useMapViewport.ts`, `src/components/maps/MapZoomControls.tsx`, `src/components/RegionMapPaths.tsx` and `src/app/assembly/AssemblyRosterMap.tsx` now provide one shared map interaction layer: wheel zoom at the cursor, pointer drag pan with a 4px drag threshold that suppresses selection clicks, touch pan and two-finger pinch, zoom in, zoom out, reset, bounded zoom 1x to 6x, selection outline on the selected region boundary, keyboard focus with Enter/Space selection, collision-free labels with zoom-dependent density, and priority labels for hovered, focused and selected places. Small districts get labels when zoomed in (district label area threshold 520 square px). See [MAP_INTERACTION.md](MAP_INTERACTION.md).

The Atlas Economy layer uses `src/lib/countries/ter/districtEconomy.ts`. Direct district records win if supplied (`status: "direct"`). Otherwise district values are clearly labelled estimates derived from regional reference output and indices using district population shares across the regions each district covers (`status: "estimate"`). A district with no regional reference is `unavailable` with a reason. Regional output is split additively across districts so district estimates reconcile to regional output and to the national total (reported `Ŧ3.24T` at the 2028 reference). Other layers (Party strength, Representation, Population) and regional layers remain. The Economy colour scale is a diverging orange-yellow to teal-green scale over index 92 to 106 with 100 baseline; the legend and selected-district card state the estimate status, share, multi-region blending and the Ŧ value.

Browser inspection on the isolated s42d dev server (Chromium/Playwright):

- `/atlas`: 48 districts loaded; initial, zoomed and selected states showed 0 label overlaps (33 labels at 100%, 47 at 256%); dragging the map did not change selection; selected boundary rendered as a cyan highlight; no console errors.
- Economy layer: weaker districts render orange/yellow and stronger districts teal/green; selected district stats showed the estimate disclaimer, `Ŧ63.82B` output and `1.97%` share. Screenshot `.cache/shot-atlas-economy-v2.png` (temporary).
- `/assembly`: chamber and Representation directory rendered; after the layout fix the roster map filled 657x588 px with 21 region paths and 20 labels. Keyboard focus plus Enter selected a region; selected region zoomed to 450% with district paths and labels; "National view" reset control appeared; dragging did not select; no console errors.

## 3. Assembly lifecycle acceptance

Isolated clone `lorsain-2-dev-terena-processing-internal-alpha-s42e-20261221` was cloned from the T78 s41d target on final source revision `e4e0720c3` and ran **14 native turns, T78 to T92, 0 warnings**. Clone preparation removed only the broken pre-fix by-election record (`6b288ebe...`, completed with a non-finalized tally and zero certified seats) and unset the vacancy receipt on the holderless C047 row, so the fixed native host could schedule the still-vacant seat. This is the same isolated-clone preparation used for the earlier s42d run; preserved s41d and s42d were not changed. Evidence: [terena-stage42-assembly-runtime-20261221.json](evidence/terena-stage42-assembly-runtime-20261221.json).

- Before: 420 roster rows, 1 vacant row, 0 Chronicle-certified posts, no active special election.
- After: 420 roster rows, 0 vacant rows, 1 Chronicle-certified post; special election `6b295c5ac4c94de4b2e73e24` completed with 6 candidates, finalized tally, 1 certified seat, assumed at turn 91, vacancy status `filled`; the certified winner holds the Assembly office and the seat row is filled.
- The run included a player character and accepted a native NPC commitment so the ordinary player lifecycle remained present.

No winner, tally or seat was fabricated. The earlier 68-turn T3 to T78 evidence is preserved under the historical filenames [terena-stage42-assembly-runtime-20261220.json](evidence/terena-stage42-assembly-runtime-20261220.json) (s41d, T3 to T78, source revision `21a59a3e`, retained despite its Stage 4.2 prefix) and `terena-stage41-runtime-20261220*.json`. Fixture and clone preparation used temporary ignored scripts under `.cache`; the exact clone and fixture mutations are listed in this report and in each evidence JSON, and no credentials are committed. Regular Assembly lifecycle and June transitions were not reached in this 14-turn window; the native vacancy resolution and special election pathway was exercised. The T97 fiscal maturity blocker remains a separate long-running economic-world issue.

## 4. Constitutional enforcement closure

The amendment catalogue audit was reconciled with native proposal validation and operative rule consumers: [TERENA_AMENDMENT_CATALOGUE_AUDIT.md](TERENA_AMENDMENT_CATALOGUE_AUDIT.md). Recomputed from `terenaAmendmentCatalogue()`:

- 21 founding baselines (never selectable)
- 21 selectable alternatives: **20 fully operative**, **1 partially operative** (`art9_provincial_competence/enumerated_provincial`)
- 37 unavailable alternatives with explicit reasons
- 79 alternatives across 21 subjects

Selectable alternatives cover: duty-conditioned citizenship (presidential eligibility), three presidential term limits, three Assembly terms, three veto override thresholds, three Court terms, three judicial review modes, enumerated provincial competence (partial), two amendment-process thresholds, and two entrenchment variants. An alternative is not selectable merely because it changes `ConstitutionalOrderState`; it must pass the availability gate and have a native consumer.

Enforced consequences:

- Presidential eligibility/filing/transition read `terenaPresidentialEligibilityWithOrder`; term limits and citizenship guard apply to future candidacies, never retroactively remove a sitting President.
- Assembly lifecycle reads `terenaAssemblyTermYears` and regular election calendars; an amendment applies to the next qualifying regular poll. Sitting members keep their mandates.
- Veto override totals read `terenaVetoOverrideFraction` for pending and future override tallies.
- New Court appointments read `terenaCourtTermYears`; sitting Justices keep their terms.
- Judicial review reads `terenaJudicialReviewRule`. Binding review strikes invalidate the challenged act: a pending bill is set to `failed`, `terenaConstitutionalRuling` is stored and further processing stops natively. Under `deferential_review`, non-manifest grounds are upheld as binding and manifest grounds need a two-thirds strike majority; `strong_review` records `requiresConstitutionalAmendmentToRevive: true`. Under `legislative_finality` the decision is advisory only (`advisory_strike` or `advisory_uphold`), non-binding, cannot invalidate an act and is recorded on the case without changing bill status. A binding ruling on an already signed bill records `invalidatedEnactedBill: true`; automatic reversal of already-applied policy effects is not implemented.
- Provincial motion admissibility reads the operative competence mode: under founding `concurrent_powers`, intergovernmental requests are admissible; under ratified `enumerated_provincial`, the native route rejects an intergovernmental request with HTTP 400 and allows a petition/priority motion.
- Amendment proposals read the operative Assembly fraction, provincial ratification count and entrenchment rules; unsupported alternatives fail closed at proposal validation and are not offered as playable choices.

Precise limitations (not enabled alternatives):

- Executive authority/delegation, cabinet formation/confidence, national emergency declaration and oversight, defence command, treaty approval and local government alternatives have no native host and remain unavailable. Their founding baseline behaviour is preserved; no stored-value-only toggle was exposed.
- `art1_republic_form/peoples_republic` is unavailable rather than linked as a proxy for executive/judicial changes.
- `art9_provincial_competence/national_supremacy` and `strong_devolution` are unavailable. The rule layer contains dormant partial hooks for them (`national_supremacy` narrows interprovincial requests and constitutional memorials; `strong_devolution` lets adopted interprovincial requests persist as priorities), but the wider fiscal, national-consent and interprovincial-negotiation mechanics are missing, so proposal validation refuses both alternatives.
- `strong_review` records the stricter revival rule but does not yet block a newly introduced similar bill.
- `duty_conditioned_citizenship` uses the existing legal-facts pipeline and adds no general civic-duty system.
- `legislative_finality` records only an advisory decision on the case; it does not change bill status. The stricter revival wording of `strong_review` is recorded on the ruling but no host currently blocks a new similar bill.

## 5. Court and provincial gameplay acceptance

Isolated fixture clone `lorsain-2-dev-terena-processing-internal-alpha-s43a-20261221` was copied from s42d T92. Documented fixture mutations on the clone only: existing player characters seated as President, one Assembly member weighted to 420 seats for the confirmation threshold, five player characters on Court seats 0 to 4, Court seat 8 vacated, four player characters as P01 provincial delegates, a fixture-ratified `enumerated_provincial` amendment, and a pending TER bill. No preserved world was mutated. Evidence: [terena-stage42-court-provinces-runtime-20261221.json](evidence/terena-stage42-court-provinces-runtime-20261221.json), **29/29 steps passed**, final turn 94.

Ordinary authenticated players exercised:

- The sitting President nominated a Justice (HTTP 201); an ordinary non-President was refused with 403 "Only the sitting President may nominate a Justice."
- An Assembly player cast a confirmation ballot (200); a non-Assembly player was refused with 403; the nomination resolved confirmed and the nominee took Court seat 8.
- An ordinary Terenan player filed a constitutional case (201); five player Justices voted (three strike, two uphold); a non-Justice was refused with 403; a player Justice delivered a binding ruling (200); the pending bill changed to `failed` natively.
- The provinces page and read model served 21 assemblies; a non-delegate was refused a motion with 400; under the fixture-ratified enumerated competence the intergovernmental request was rejected with 400 "Enumerated provincial powers do not include intergovernmental requests; use a petition."; a player delegate opened a priority motion (201), four delegates cast weighted ballots (200 each), the motion resolved adopted (quorum met, yes 1370, no 0) and the priority persisted as a provincial consequence at turn 94.

The President's office, Assembly membership and Court seats are existing native offices; no nonexistent office was used. The fixture seat weight of 420 is a test fixture for the confirmation threshold and is stated in the evidence `fixtureNote`; the s42d world itself was not changed.

## 6. NPC refinement

The 68-turn T3 to T78 runtime evidence remains valid. The T78 snapshot recorded **53,769 collective NPC action points across 539 NPCs with points** (512 profiled), and recent activity with 5,694 `leadership_vote` records versus 12 `policy_advocacy` records. Review findings:

- Repeated identical votes: NPCs already holding a valid national or caucus vote were casting the same choice again on later cooldowns, consuming the action and crowding out other political work. `processTerenaPoliticalActivity` now loads existing valid national party and caucus chair votes and skips re-casting when the existing candidate is still active. This adds no quota or resource.
- Fallback priorities: when no higher-priority action occurs, NPCs now rotate deterministically among real Assembly agenda work (`legislative_activity`, using up to 20 actual open/proposed/enrolled/veto-override bills, new memory kind), policy advocacy (all NPPs), and faction organizing. Commitments remain on the existing relationship custody and cooldowns; career development remains through existing candidacies, ambitions and party/faction/office rules.
- Caucus chair eligibility: the country-neutral `caucusChairCandidacyEligibility` rule requires active membership in the caucus and forbids chairing a second caucus. Terena keeps the `terenaFactionChairCandidacyEligibility` wrapper for its faction vocabulary. It is enforced for player entry, NPC candidacy, and in `caucusChairElections` resolution (active membership and no dual chair, tracking occupied chairs within a batch). An NPC who chairs the current caucus cannot switch factions. This integrity rule applies to all caucus chair elections, not only Terena.
- Stored AP excess 53,769 is legacy accumulation (points above the spend cadence), not a resource to be drained or manufactured; no artificial AP limit, quota or parallel engine was added.

Post-refinement runtime observation (isolated clone `s44b` from s42d, T92 to T95, 3 native turns, `--assembly-only`, source revision `bf2dadb76`; the later pure-rule extraction and map/economy cleanups did not change the exercised NPC branches, evidence: [terena-stage42-npc-refinement-runtime-20261221.json](evidence/terena-stage42-npc-refinement-runtime-20261221.json)):

- All 3 turns passed health, warnings 0, preserved worlds unchanged.
- AP total 53,777 before, 53,767 / 53,769 / 53,776 after the three turns; 539 NPCs with points stayed constant.
- `policy_advocacy` recent records rose 8 to 99; `leadership_vote` recent records fell 5,735 to 5,453; `faction_organizing` 340 to 366; `faction_switch` 17 to 180 as NPCs previously occupied by repeated votes reached the existing faction-switch branch (12-turn cooldown, loyalty below 75). This is an observed wave in the clone, not a tuned quota.
- `legislative_activity` was **0** in this window because the s42d world had only signed bills and no open bills in the queried statuses.
- Open-bill observation (isolated clone `s44d` from s42d, T92 to T93, 1 native turn, 0 warnings, `--assembly-only`, source revision `e4e0720c3`, one fixture active bill in `bills` with empty provisions): recent records changed from before (`leadership_vote 5735`, `commitment_offer 11`, `faction_organizing 340`, `faction_switch 17`, `leadership_candidacy 32`, `policy_advocacy 8`) to after (`leadership_vote 5636`, `commitment_offer 11`, `faction_organizing 340`, `faction_switch 81`, `leadership_candidacy 34`, `policy_advocacy 28`, `legislative_activity 13`); AP total 53,767; preserved worlds unchanged. Evidence: [terena-stage42-npc-open-bill-runtime-20261221.json](evidence/terena-stage42-npc-open-bill-runtime-20261221.json).
- No new caucus chair election resolved in these 3 turns. The legacy dual chair inherited by the clone (same chair on Workers' Left and Reform Labour from pre-fix data) remains in the clone; the new eligibility rule prevents new dual-chair candidacies and resolutions but does not silently unseat an existing legacy chair.
- Commitments: the clone snapshot showed 11 NPP-initiated offers, none newly offered during these 3 turns; negotiation and commitments remain bounded by existing relationship state, trust/affinity thresholds and the 8-turn offer cooldown. No forced offers or lower thresholds were added; the run used `--assembly-only` and did not assert new offers. Career development remains on existing candidacy declarations, ambitions and native party/faction/office eligibility, which the vote-skip and fallback rotation already free from dead-end vote repeats.

## 7. Documentation outputs

- Reconciled: [HANDOFF.md](HANDOFF.md), [MASTER_PLAN.md](MASTER_PLAN.md), [TERENA_AMENDMENT_CATALOGUE_AUDIT.md](TERENA_AMENDMENT_CATALOGUE_AUDIT.md), [RUNTIME_VERIFICATION.md](RUNTIME_VERIFICATION.md), [GAMEPLAY_VERIFICATION.md](GAMEPLAY_VERIFICATION.md), [STAGE_3_POLITICAL_ECOSYSTEM.md](STAGE_3_POLITICAL_ECOSYSTEM.md) and this report.
- Permanent new references: [MAP_INTERACTION.md](MAP_INTERACTION.md) and [GEOGRAPHIC_TOPOLOGY.md](GEOGRAPHIC_TOPOLOGY.md).
- Preserved evidence: the nomination-host and autonomous-politics evidence files remain untouched and listed in the evidence directory.
- Institutional dependencies still needed for future closures: native executive regulation/delegation and confidence procedures; national emergency declaration/renewal/termination; defence deployment authority; treaty negotiation/ratification workflow; municipal/charter-city institutions; proportional/plurality/assembly presidential count modes; non-STV Assembly count modes; party registration/ballot-status restrictions; rights limitation and press licensing integration; national referendums and election-interlock entrenchment; a generic enacted-bill policy rollback engine; a live data repair path for pre-existing dual faction chairs.

## 8. Verification status

- Typecheck: `node scripts/ci/typecheck.mjs` passes all five partitions.
- Focused tests: 15 files / 80 tests passed, covering activity rules and pure fallback helpers, caucus-chair elections and resolver eligibility filtering, chair-election entry route denials, judicial review (including the pending-bill stop), map viewport, map labels (including priority-rank collision), shared economy colours, district economy, constituency geography, constitutional law and amendment catalogue, Assembly lifecycle host, Assembly filing, Assembly election rules and stale/cancelled campaign archival.
- Architecture audit: `npm run architecture:audit` passes `scripts/architecture-audit.mjs` and all 32 contract files / 316 tests. The milestone fixed all findings introduced by this branch: batched Assembly tally writes in `assemblyLifecycleHost.ts`, batched NPC commitment receipt lookup in `activity.ts`, replaced four literal `"TER"` comparisons outside `src/lib/countries` with `isTerenaCountry`, and refreshed the `terena_constituencies.geojson` hash in `terenaCanonicalSources.json` for the regenerated geography.
- Browser: Atlas, district Economy layer, Assembly chamber and roster map inspected in Chromium on the isolated s42d world as described above.
- Court/provincial runtime: 29/29 authenticated-player steps on isolated s43a fixture clone.
- NPC runtime: 3-turn post-refinement clone s44b observation after the batching commit (results matched the earlier s44a run exactly) and 1-turn clone s44d open-bill observation on final code; limits are stated above.
- Not checked: broad unit suite, production build, Windows lifecycle, a fresh T3 to T78 rerun (blocked by the separate T97 fiscal maturity), a new caucus chair election resolved under the dual-chair rule, enacted-bill policy reversal after a Court ruling, and touch or light-theme browser inspection.
