# Terena constitutional amendment catalogue audit

This audit classifies all 21 subjects and 79 alternatives in `src/lib/countries/ter/data/constitutionalAmendments.ts` after the Stage 4 constitutional expansion.

## Classification totals

| Class                   | Count | Meaning                                                                                                        |
| ----------------------- | ----: | -------------------------------------------------------------------------------------------------------------- |
| Founding arrangements   |    21 | The current constitutional baseline. Listed for clarity and never selectable as amendments.                    |
| Selectable alternatives |    40 | Mapped to operative values and rules in the native constitutional order.                                       |
| Unsupported mechanics   |    18 | Listed with a specific reason and refused by native proposal validation until the relevant institution exists. |
| Total                   |    79 | 21 subjects across Articles I to XII.                                                                          |

## Operative rule layer

Ratified amendments update `ConstitutionalOrderState` and the central rules in `src/lib/countries/ter/rules/constitutionalLaw.ts`. Every selectable alternative changes at least one operative rule value. No alternative grants presidential amendment authority.

Lifecycle hooks exposed for native authorities:

- `terenaAssemblyTermYears`, `terenaAssemblyRegularElectionOnOrAfter`, and `terenaAssemblyCalendarFor` for regular Assembly polling and terms.
- `terenaPresidentialTermLimit` and `terenaPresidentialEligibilityWithOrder` for future presidential candidacies.
- `terenaVetoOverrideFraction` and `terenaVetoOverrideSeats` for presidential veto override tallies.
- `terenaCourtTermYears` for new Constitutional Court appointments.
- `terenaJudicialReviewRule` for constitutional review powers.
- `terenaExecutiveAuthorityRule`, `terenaCabinetFormationRule`, `terenaProvincialCompetenceRule`, `terenaLocalGovernmentRule`, `terenaEmergencyRule`, `terenaDefenseControlRule`, and `terenaTreatyApprovalRule` for the corresponding institutional rules.
- `terenaConstitutionalRules` for the read model used by the Constitution page and API.
- `readTerenaConstitutionalOrder` for hosts that need the current operative order.

## Enforced alternatives

### Presidential term limits

- `single_term_limit`: one elected term maximum.
- `three_term_limit`: three elected terms maximum.
- `no_term_limit`: no limit on re-election.
- The founding two-term limit remains the default.

### Assembly term lengths

- `three_year_assembly`: three-year regular poll interval.
- `five_year_assembly`: five-year regular poll interval.
- `six_year_assembly`: six-year regular poll interval.
- The founding four-year cycle remains the default.

### Veto override thresholds

- `fifty_five_override`: 55 percent of seated seats.
- `three_fifths_override`: 60 percent of seated seats.
- `three_quarters_override`: 75 percent of seated seats.
- The founding two-thirds threshold remains the default.

### Constitutional Court terms

- `six_year_court`: six-year non-renewable term.
- `nine_year_court`: nine-year non-renewable term.
- `fifteen_year_court`: fifteen-year non-renewable term.
- The founding twelve-year term remains the default.

### Executive, cabinet and judicial institutions

- Executive authority: `standard_presidential`, `strengthened_executive`, `assembly_dominant`.
- Cabinet formation: `assembly_confidence`, `party_slate`.
- Judicial review: `strong_review`, `deferential_review`, `legislative_finality`.
- Republic form: `peoples_republic` (linked to strengthened executive and deferential review).

### Provincial and local institutions

- Provincial competence: `enumerated_provincial`, `national_supremacy`, `strong_devolution`.
- Local government: `shared_local_gov`, `nationally_directed_local`, `metro_charter_cities`.

### Emergency, defense, treaty and citizenship rules

- Emergency powers: `narrow_assembly_supervised`, `broad_executive_emergency`, `assembly_declared_only`.
- Defense control: `joint_command`, `executive_command`.
- Treaty approval: `assembly_and_provinces`, `executive_alone`, `supermajority_assembly`.
- Citizenship: `duty_conditioned_citizenship` (prior public service requirement for presidential candidacy).

### Amendment procedure and entrenchment

- `three_fifths_plus_11_provinces`: three-fifths Assembly approval and ratification by 11 provinces.
- `three_quarters_only`: three-quarters Assembly approval without provincial ratification.
- `heightened_threshold_core`: higher Assembly threshold for core provisions.
- `hard_entrenchment`: absolute prohibition on amending foundational provisions.

## Unsupported alternatives

Eighteen alternatives stay unavailable with explicit reasons:

- `art12_amendment_process/simple_plus_referendum`: national referendum is not implemented.
- `art12_unamendable_core/soft_entrenchment`: election interlock is not implemented.
- `art12_unamendable_core/referendum_core_entrenchment`: core referendum is not implemented.
- `art3_presidential_election_mode/plurality`, `majority_runoff`, `assembly_selection`: native presidential counts use ranked-choice voting.
- `art4_assembly_election_mode/closed_list_pr`, `mixed_member`, `fptp`: native Assembly elections use STV.
- `art7_party_system/restricted_registration`, `single_legal_party`, `nonpartisan_candidates`: party registration and ballot-status restrictions are not wired into native party and election administration.
- `art2_civil_liberties/broad_democratic_liberties`, `security_qualified_liberties`, `restricted_political_expression`: rights limitation and proportionality rules are not wired into native rights enforcement.
- `art2_press_freedom/licensed_press`, `state_media_priority`: media licensing and state broadcast priority are not wired into native press coverage.
- `art1_republic_form/unitary_party_republic`: requires the unimplemented single-party ballot regime.

## Transition behaviour

- Sitting Assembly members keep their mandate until the regular transition or a lawful vacancy process. A term-length amendment governs the next qualifying regular poll cycle.
- Sitting justices keep their appointed term. A judicial term amendment applies to new appointments only.
- A presidential term-limit amendment applies to future candidacies and never removes a sitting president.
- The veto override rule applies to pending and future override tallies, not completed enactments.
- Existing amendment proposals retain the Assembly and provincial thresholds recorded when they were opened.
- Legacy ratified records with separate numeric `rulePatch` values are normalized on read without rewriting stored history.

## Ratification behaviour

Proposals use a separate Assembly seat-weighted ballot with no presidential signature or veto. Where the current order requires provincial ratification, each native provincial assembly resolves from its seated delegates. Delegates come from actual resident party organization officers and carry the organization's canonical `organizationUnits` weight. Party delegates vote according to their party's actual Assembly ballots on the proposal. Unsupported alternatives fail closed at proposal validation and are not presented as playable choices.
