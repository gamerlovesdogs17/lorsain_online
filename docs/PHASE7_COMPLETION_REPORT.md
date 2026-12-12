# Phase 7 completion report

**Status:** Release candidate ready for stakeholder review (auto-deploy remains disabled).  
**Baseline:** Phase 6.3 RC `f4d90d5`  
**Final tip:** `8bf4a09` (docs report commit; tip may advance by one docs pin after push)  

## Scope preserved

- Concept E dual themes (navy / steel / gold)
- Existing political systems and canonical Terena content
- No AI imagery (manual SVG branding + PNG rasters via local vector rasterization)
- World calendar not started; invitations not sent; production data not wiped

## 1. Administrator controls visibility

- Per-account setting `showAdminControls` (default **enabled**)
- Presentation only — server authorization unchanged
- When disabled: contextual admin chrome hidden on ordinary gameplay pages
- Settings retains the preference control and a discreet **Open administration** link

## 2. Branding and favicon

Concepts explored (manual SVG, Concept E palette):

1. **Parliamentary pediment + chamber** (selected) — `lorsain-mark.svg`
2. Columns / civic arcade — `lorsain-mark-alt-columns.svg`
3. Heraldic shield — `lorsain-mark-alt-shield.svg`
4. Monogram “L” — `lorsain-mark-alt-monogram.svg`

Implemented consistently: favicon (16/32 PNG + SVG), Apple touch 180, navigation mark, layout metadata. Distinct from Terena national seal.

## 3. Public profile vs profile settings

- Public `/politicians/[slug]` is a dossier for owners and visitors
- Editing lives at `/politicians/[slug]/settings`
- Player menu: **My profile** / **Profile settings** / **Settings** (account)

## 4. Assembly institutional redesign

- Chamber leadership gallery (Speaker prominence + vacancy states)
- Legislative business primary (open votes, bill catalogue, archive, drafts)
- Chamber overview / hemicycle composition
- Membership directory secondary with party + district filters

## 5. Leadership vacancies, contests, tick labels

**Initialization:** Canon seed (`canon-world`) appoints Speaker (NPC002 Daria Soren) and President from starting figures. Observed vacancies for non-canon offices (e.g. American-style floor leaders) are intentional — Terena does not define those offices.

**Contests:** Opening a leadership contest remains allowed while paused / awaiting launch (preparation). Casting leadership ballots is gated while paused (`423` with explanation). UI copy distinguishes prepare vs run.

**Manual advancement:** Admin copy labels worker `advance_tick` as **Advance one in-game month** (not an hourly processing tick).

## 6–7. Ideology colors and contrast

- Direction-aware orientation accents (economic / social / foreign / institutional)
- Navigation player name/meta use nav-specific foreground tokens on the navy bar

## 8. Statistics discontinuity

**Root cause:** `scenario_history` forward-simulated ~36 months from a fresh economy seed, while `canonical_baseline` at playable start uses the authoritative world `economyRuntime`. Terminal history therefore drifted away from the playable baseline, producing chart jumps.

**Reconciliation:** Last six pre-start national `scenario_history` points are linearly blended toward the playable baseline (`blendHistoryTowardTerminal` / `reconcileScenarioHistoryTerminal`). Simulation / player outcomes are not rewritten. Charts gain scenario-start marker, unit tooltips, and gentler axis padding.

## 9–10. Maps

- Province choropleth: seat-weighted aggregation for Assembly representation
- Constituency campaign focus: auto viewBox from path bounds + padding + national reset
- National contests retain national view

## 11. Internal ID scrub

- Central helpers in `apps/web/src/lib/display-names.ts`
- Agenda candidacy / election titles use `formatElectionTitle`
- Urgent action rows keep kind / title / detail visually separated

## 12. Defect register

See `docs/qa/phase7/DEFECT_REGISTER.md`.

## 13. Tests

- `apps/web/src/lib/display-names.test.ts`
- `apps/web/src/lib/admin-ui-preference.test.ts`
- `apps/web/src/lib/map-bounds.test.ts`
- `packages/db/src/services/statistics-history-blend.unit.test.ts`
- Web `tsc --noEmit` clean for Phase 7 changes

## 14. Deployment

- Push RC to `master`
- **Auto-deploy remains disabled** — do not deploy without stakeholder review
- Do not resume world calendar or send invitations

## Remaining limitations

- NPC leadership portraits may still show initials where no approved human portrait exists
- Full membership filters for every leadership role depend on office data density
- Historical statistical series prior to modeled scenario_history remain limited to seeded estimates
- Production repair of already-written scenario_history runs additively via reconciliation on next statistics ensure pass
