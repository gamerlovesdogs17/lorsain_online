# Phase 6 Completion Report — Political Identity & Institutional Immersion

**Baseline:** Phase 5E Concept E RC `7e48026`  
**Final tip (this push):** recorded after push as tip SHA commit  
**Content SHA before tip:** see git log (`ec14713`+ QA/docs commits)  
**Deploy:** **No deploy.** No calendar start, invites, or production wipe.

## Requirement-by-requirement

| Area | Verdict | Notes |
|------|---------|-------|
| 0 Audit + register | **Met** | `docs/PHASE6_IMPLEMENTATION_REGISTER.md` |
| 6A Portraits / entities / dates | **Met** | Authoritative `resolvePortraitUrls` / `getApprovedPortraitUrls`; profile no longer leaks pending as public; `PoliticianPortrait` onError fallback; `PoliticianIdentity` / `PartyIdentity`; `format-display.ts` for real-world vs game calendar |
| 6B Stance system | **Met** | `stance-registry.ts` for all 16 `ISS_*`; −10..+10 display; derived broad orientations; dropdown `StanceEditor`; batch PUT APIs; party directory uses **live** platforms |
| 6C Politician profiles | **Met** | Dossier header, section nav, Overview / Positions / Career / Electoral / Legislative / Activity / Relationships; owner editor vs public `PlatformTable` |
| 6D Parties / leadership / caucuses | **Met** | Dense directory with orientations + leader portraits; party page leadership slots (vacant vs filled), membership chips, faction descriptions labeled honestly, seat-total map context |
| 6E Campaigns | **Met** | Stage track, human deadlines, richer candidates/polling/results; national elections reuse stage track |
| 6F Agenda | **Met** | Role-adaptive sections (urgent, electoral, legislative, executive, communications); guide demoted to details |
| 6G Visualization | **Partial → improved** | Shared chips, tables, dossiers, assembly portraits; further density polish remains on some institutional pages |
| 6H QA | **Mostly met** | Isolated `lorsain_phase5d` reused; `qa:phase6-acceptance` **10/10 PASS**; **88** dual-theme screenshots reviewed spot-check (profile, parties, party detail); full dual-account portrait approve/replace browser matrix still thinner than ideal |
| Non-goals | **Honored** | No AI imagery, no deploy, no fabricated production stats, Concept E preserved |

## Portrait bug — root cause & fix

**Cause:** Profile used any **active** `200w` variant URL without requiring `moderationStatus === "approved"`, while lists used the approved-only batch resolver. Pending uploads therefore appeared (to owners via asset ACL, or as broken images to others) on profile but not on candidate/directory surfaces.

**Fix:** Single policy in `apps/web/src/lib/portraits-batch.ts` (`resolvePortraitUrls`): public = approved+active; owner pending preview only with `viewerAccountId`; NPC/missing/rejected → initials. Profile and shell use this path. `PoliticianPortrait` falls back on `onError`.

## Ideological methodology

- Storage remains **−1..+1** on `politician_policy_positions` / `party_platform_positions`.
- Display = internal × 10; nearest named rung for selects; stored precision not rewritten by display.
- Broad economic / social / foreign / institutional orientations are **derived** with documented weights in `stance-registry.ts` (social inverts `ISS_POLICING`). Presets only fill draft detailed positions.
- Missing personal positions stay **unset** (not silently invented). Party platforms seed from canonical templates via `listPartyPlatform` ensure.

## Simulation impact

Electorate rebuild already preferred personal positions then party platform — unchanged. Stance UI increases fill rate when players save. No new cohesion/finance stats invented.

## Tests & screenshots

- Unit: `packages/content` `stance-registry.test.ts` PASS  
- Acceptance: `docs/qa/phase6/acceptance.json` — theme, login, agenda, stance UI, parties orientation, party leadership, election stage, campaign deadlines, positions API gate, NPC profile  
- Screenshots: `docs/qa/phase6/screenshots/` (88 files; light+dark × desktop+mobile; includes party detail, politician profile, campaign, authenticated agenda/create/messages/issues)

### Visual review (honest)

- Parties directory shows live orientation summaries and leader identity chips — clear immersion win vs Phase 5E sentence chips.
- Politician dossier IA is substantially richer; many NPC fixtures correctly show empty positions/relationships (honest empties, not fabricated).
- Party leadership grid distinguishes vacant vs filled roles; initials dominate where no approved portraits exist (expected).
- Campaign/agenda/stage tracks read as political workspace rather than admin CRUD.

## Known limitations

1. Dual-account portrait upload → approve → site-wide propagation browser proof is only partially automated (policy unitized; full fixture matrix follow-up).
2. Character-creation stance capture UX still primarily via `/issues` after create.
3. Caucuses have no independent ideology table — presentation is descriptive + membership counts only.
4. Some institutional pages still lean card-heavy relative to densest PPUSA references (by design Concept E, not a clone).

## Deploy status

**Not deployed.** RC pushed to `master` for stakeholder review only.
