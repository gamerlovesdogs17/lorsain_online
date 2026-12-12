# Phase 6.1 Visual QA Register

Baseline: Phase 6 RC `cb70a2a`. Fixture stamp: `phase61_fixed` (see `scripts/seed-phase6-fixtures.mjs`).

Screenshots are expected under `docs/qa/phase61/screenshots/` after `pnpm qa:phase61-acceptance` / screenshot runs against an isolated DB. Do not count login redirects or error pages as route coverage.

| Route | Theme | Viewport | Fixture state | Screenshot path | Review status | Defects | Corrections |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/agenda` | dark | 1440×900 | Ava leader + messages | `screenshots/agenda-desktop-dark.png` | pending capture | — | Stance/agenda density CSS tightened in concept-e |
| `/agenda` | light | 390×844 | Bram incomplete ideology | `screenshots/agenda-mobile-light.png` | pending capture | — | — |
| `/issues` | dark | 1440×900 | Ava complete platform | `screenshots/issues-desktop-dark.png` | pending capture | prior dirty-save rewrite | Dirty-only StanceEditor |
| `/politicians/p61-ava-phase61_fixed` | dark | 1440×900 | approved portrait | `screenshots/dossier-ava-desktop-dark.png` | pending capture | — | Portrait fallback + messages portraits |
| `/politicians/p61-bram-phase61_fixed` | dark | 1440×900 | pending portrait (owner) | `screenshots/dossier-bram-owner-dark.png` | pending capture | — | Owner-preview policy retained |
| `/parties` | dark | 1440×900 | leadership portraits | `screenshots/parties-desktop-dark.png` | pending capture | card-heavy | Reduced faction list chrome |
| `/parties/PARTY_LAB` (or live canon) | dark | 1440×900 | caucus platforms | `screenshots/party-lab-desktop-dark.png` | pending capture | no caucus ideology | CaucusPlatformPanel added |
| `/create` | dark | 1440×900 | ideology step | `screenshots/create-ideology-desktop-dark.png` | pending capture | missing ideology step | Step 5 StanceEditor draft |
| `/admin` UX settings | dark | 1440×900 | admin account | `screenshots/admin-ux-desktop-dark.png` | pending capture | — | Ideology penalty toggles |
| `/messages` | dark | 1440×900 | fixture message | `screenshots/messages-desktop-dark.png` | pending capture | no portraits | Inbox portrait enrichment |
| `/campaign/[electionId]` | dark | 1440×900 | contested C001 | `screenshots/campaign-desktop-dark.png` | pending capture | — | — |
| `/assembly` | dark | 1440×900 | bill votes | `screenshots/assembly-desktop-dark.png` | pending capture | — | — |

## Review notes

- Portrait rendering must be verified by image decode (`naturalWidth`), not merely `<img>` presence.
- Ideological dropdowns must show nearest named rung without rewriting stored precision until the player edits that issue.
- Mobile overflow check is part of acceptance (`mobile_agenda_no_horizontal_overflow`).
- Status `pending capture` means the register row is defined; run fixtures + screenshot harness on the isolated DB before marking reviewed.
