# Stage 2: Lorsain identity, world and visual overhaul

Scope: isolated development target `lorsain-2-dev-terena-stage2-20261220`, branch `rebase/ahd-integration`, base `91588412226517eaee7456ec9db75b38704c88ba`. No promotion, production deployment, force push or historical checkpoint change.

## Delivered

- Active country is Terena only. The new shell, navigation and landing page serve domestic routes directly. Inactive country layouts redirect to `/dashboard`. Historical scenario and world UI code is removed from active routes.
- Canonical archive geography is the national atlas. The atlas supports all 21 regions and 48 constituencies with regional selection, representation, party strength, population, economy and election overlays.
- `Ŧ` is the central display symbol through `src/lib/currency/lorsainCurrency.ts`: `Ŧ25,000`, `Ŧ50B`, `Ŧ3.24T`. Internal `TRN` accounting codes, values and calibration are unchanged.
- Local username/password registration and login replace the inherited social sign-in screen. Google, Discord and Apple buttons, commercial branding and consent telemetry are absent from the player UI. Password, session, authorization, age and administrator controls remain.
- Legal and help routes are concise private-project notices at `/about`, `/privacy`, `/terms` and `/contact` (`admin@lorsain.online`).
- Navy, steel and gold Lorsain design system in `src/app/lorsain.css` and `src/components/lorsain/`.
- Redesigned screens: landing, login, register, character creation, national dashboard, national atlas, Assembly hemicycle, government, parties, constitution browser and amendment catalogue, Chronicle, economy, player dashboard, plus the Lorsain shell.
- Obsolete routes redirect to active screens. Legacy `/help`, `/leaderboard`, `/war`, `/congress`, `/whitehouse`, `/national` and party links no longer send players to Earth country pages.
- Inherited tutorial welcome prompt and first-touch acquisition cookie are removed from the active shell. The inherited tutorial mount remains available only through retained code, not the player journey.
- Business-leader NPP seeds now use native `-5..5` policy positions (`0,0`) so fresh-world NPC direct interaction and commitments work without a database override.
- Party detail pages, political directory, profile and NPP interaction screens keep native data and commands under the Lorsain shell; the NPP panel verifies paid interaction, relationship, offers and commitments.

## Audit classification

| Area | Class | Result |
| --- | --- | --- |
| Lorsain shell, design tokens, landing, auth, dashboard, atlas, Assembly, government, parties, constitution, Chronicle, economy, player | Retain / adapt | New Lorsain implementation connected to native data |
| Canonical Terena provinces, constituencies and constitution assets | Retain | Used unchanged from archive/content |
| Native turn, fiscal, party, Assembly, NPC interaction and commitment services | Retain | Native APIs and commands preserved |
| Earth countries, world conflicts UI, historical landing, old navbar/sidebar | Remove | Deleted from active routes |
| Google, Discord, Apple sign-in UI, cookie consent, PostHog/Umami mounts, static landing rewrite, acquisition cookie | Remove | Not mounted in the active player shell |
| Patreon, Discord, commercial legal copy, external support links | Remove / adapt | Removed from player navigation and notices; upstream attribution retained |
| AHD upstream engine attribution and licences | Retain | Preserved in repository and concise footer notice |
| Old analytics, landing-eligibility and registration helper modules | Archive-only code | No active callers; listed in Knip baseline with justification because their unit tests remain |
| Admin `/control` | Preserve | Functional for administrators; inherited staff tool names remain, including the Patreon tool tab |

## Retained technical references

Internal `TRN`, country code `TER`, upstream `A House Divided` attribution, upstream licence notices, historical docs/checkpoints and retained native modules still contain inherited names. They are not player-facing branding. Inactive analytics and legacy country modules may still name Earth countries for historical tests; active routes do not expose them.

## Verification on fresh target

- Registration and local login: browser form login succeeded and redirected to `/profile`.
- Character creation: local form created Alina Voss in Arven, Civic Reform Party, with `25` actions and `Ŧ2,500,000` cash.
- Desktop screens verified with screenshots: dashboard, atlas, Assembly, government, parties, constitution, Chronicle, economy, player dashboard and profile.
- Mobile captures: 390x844 dashboard and navigation menu. The mobile dashboard layout was readable and the menu exposed domestic navigation.
- NPC interaction: opened `/politicians/npp/1`, ran a paid private meeting (`+5` relationship, 3 actions), offered a meeting-follow-up commitment and saw it accepted. `/player` displayed the accepted commitment, and it remained after reload.
- Reload persistence: player dashboard retained character and commitment state.
- Administrator `/control`: opened 200 for an administrator on the isolated target.

## Limits and remaining dependencies

- Native time progression is refused for `2028-default` by `developmentProcessingRefusal`: the existing qualification gate blocks a full turn. One start/process attempt returned the refusal and the world stayed at turn 1. No gate was bypassed and no fake turn was written. This is an explicit outstanding dependency.
- Full political profile redesign is partial: profile and political directory retain native inherited layouts under the Lorsain shell. The dedicated player dashboard and NPP interaction panel are redesigned.
- Party detail and full directory routes still use inherited components under the active shell.
- `gh` is unauthenticated, so issue #3 was not updated remotely. It remains open and partial.
- The full broad unit suite was not run; targeted tests, five typecheck partitions, the `npm run verify:build` production build and 316/316 architecture contracts pass.
