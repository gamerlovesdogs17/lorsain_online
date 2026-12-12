# Phase 7 stakeholder defect register

| Route | Observed defect | Root cause | Severity | Correction | Verification |
| --- | --- | --- | --- | --- | --- |
| Agenda urgent actions | Title merged with kind/status; showed `C044` | Grid CSS + raw election title | High | `formatElectionTitle` + agenda item grid hierarchy | Unit tests + visual CSS |
| Nav player pill (light) | Politician name unreadable | Page theme text tokens on navy nav | High | `--color-nav-text` scoped to `.lo-nav .lo-player-name` | Contrast CSS in concept-e |
| Profile | Owner view auto-opened editors | `isOwner` gated edit UI on public page | High | Public dossier + `/politicians/[slug]/settings` | Route separation |
| Assembly | Membership directory dominated landing | IA order | High | Leadership + legislative business first; membership secondary | Assembly page redesign |
| Assembly leadership | Thin text-only Speaker/President | Snapshot lacked party/portrait presentation | Med | Leadership gallery + vacancy states | Snapshot API + UI |
| Leadership contests | Ambiguous pause behavior | Ballots lacked pause gate; prep vs run unclear | High | Pause gate on ballots; open contest remains preparatory | API 423 + UI copy |
| Admin `advance_tick` | Misread as hourly tick | Labeling | Med | Explicit “one in-game month” copy | AdminWorldTiming |
| Statistics charts | Jump at scenario start | Forward-simulated history drifted from playable baseline | High | Terminal blend toward canonical baseline | Unit + reconcile helper |
| Province maps | Weak/missing political fill | Parent `fillById` incomplete | High | Seat-weighted aggregation on elections | ElectoralMap parents |
| Campaign maps | National scale for constituency races | No focus mode | High | `focusConstituencyId` + padded viewBox | map-bounds tests |
| Branding | Generic/weak favicon | Under-designed mark | Med | Manual SVG Concept E marks + PNG rasters | `/brand/*` assets |
| Ideology dossier | Weak visual distinction | Accent-only scores | Med | Direction-aware lean colors per orientation | OrientationSummary CSS |
| Admin UX | Admins forced into admin chrome while playing | No presentation preference | High | Per-account `showAdminControls` | Settings + preference helper |

Additional notes from live/route review:

- Discreet administration link retained under Account settings when admin chrome is hidden.
- Raw IDs remain acceptable in URLs and labeled admin diagnostics only.
- World calendar not resumed; invitations not sent; production data not wiped.
