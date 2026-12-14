# Authenticated gameplay evidence (Phase 10)

## Environment

| Item | Value |
| --- | --- |
| Database | Isolated `lorsain_phase10` on `127.0.0.1:54329` |
| Portraits | `.data/portraits-phase10` |
| Web | `http://127.0.0.1:3010` |
| Password (local only) | `Phase10-Auth-pass-32chars!!` |
| Seed | `scripts/seed-phase10-auth-roles.mjs` |

**Not production.** No production credentials or records were modified.

## Fixture roles

| Key | Email | Character | Role fixture |
| --- | --- | --- | --- |
| A | `p10-a-p10auth@example.local` | Aria Quill | Unelected politician (LAB) |
| B | `p10-b-p10auth@example.local` | Bram Holt | Ordinary party member (NU) |
| C | `p10-c-p10auth@example.local` | Cora Venn | Active campaign candidate (CR, C003) |
| D | `p10-d-p10auth@example.local` | Dane Merrow | Assembly member (LAB) |
| E | `p10-e-p10auth@example.local` | Elena Pryce | Party member / leadership-path (GRN) |
| F | `p10-f-p10auth@example.local` | Felix Ard | Minister of Finance (fixture appointment) |
| G | `p10-g-p10auth@example.local` | Gwen Orlan | President-adjacent view account |

Office fixtures are explicit seed assignments; ordinary journey testing uses Account A organizing and Account C campaign actions without bypassing AP costs.

## Observed journeys

### Unelected (A)

- Agenda first viewport: identity, actions left, opportunities, then organizing desk.
- Organizing action executed: `Constituency outreach recorded. Recognition now 0. 4 actions remain this month.`
- Evidence: `visual-evidence/after/10-agenda-unelected-light.png`, `walkthroughs/01-organize-before.png`, `walkthroughs/02-organize-after-feedback.png`.

### Candidate (C)

- Campaign desk at `/campaign/{electionId}` with funds 12.5, volunteers 4, differentiated action catalogue.
- Campaign action consumed AP (5→4) and wrote ledger entry.
- Evidence: `after/12-campaign-auth-light.png`, `after/19-campaign-mobile-light.png`, `walkthroughs/03-campaign-before.png`, `walkthroughs/04-campaign-action-after.png`.

### Minister (F)

- Finance ministry shows embedded authoritative indicators (revenue, expenditure, balance, debt, fiscal pressure) plus directive desk restricted to sitting minister.
- Evidence: `after/13-ministry-finance-auth-light.png`, `after/08-ministry-finance-light.png`.

### Role agendas

Captured for A/B/C/D/E/F under `visual-evidence/after/10*-agenda-*.png` and returning-player copies under `visual-evidence/returning-player/`.

## Usability findings (demonstrated)

1. Campaign fixtures must include `election_windows` or the desk 404s — fixed in seed + page fallback.
2. Organizing buttons label cost (`1 AP`) rather than action name — feedback text carries the identity.
3. Authenticated homepage can still surface marketing hero for some sessions — agenda remains the primary desk.
4. Directory default alphabetical page under-represents atlas coverage; **National leadership** filter shows portraits first.

## Multiplayer note

Seven human politicians share the isolated world. Competing campaigns / cross-endorsements are pathway-ready; a dedicated two-player certification pass remains outstanding (see DEFECT_REGISTER).
