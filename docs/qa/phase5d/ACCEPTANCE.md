# Phase 5D acceptance checklist

Run against a live local/staging world after RC deploy (not done in this RC push).

## First-time player workflows (14)

1. Land on `/` — brand, era, Register/Login, Assembly composition, developments.
2. Register (open/invite/closed modes behave correctly).
3. Sign in — split auth desktop; form-first mobile.
4. Create politician — numbered steps; sticky checklist; submit enabled when complete.
5. Agenda HQ — politician name (not username); no `TERENA_2028`; days labeled correctly.
6. Global search finds politician / party / constituency / bill.
7. Player menu — view politician, settings, sign out.
8. Join/browse parties — table shows chair and stances.
9. Open Assembly — leadership strip + hemicycle + bills subnav.
10. Open a bill — readable status; provisions without raw metric deltas.
11. Elections — national cycle lists all constituency races (not capped at 20).
12. Campaign page reachable for a home constituency race.
13. Messages compose — search recipient; deep-link `?to=slug` works.
14. Help handbook loads; WorldStatusBanner shows date/actions.

## Structural

- [ ] 48 constituency races reachable for an open national cycle (map, table, or search).
- [ ] Admin UX settings persist after worker heartbeat (portrait mode + relocation flag).
- [ ] Pending portraits stay private; approved portraits show in shell/profile.
- [ ] Relocation updates home only; no seat transfer; penalty remains off by default.

## Screenshots

Capture desktop + mobile into `docs/qa/phase5d/` after staging is up: home, login, create, agenda, elections cycle, assembly, party table, profile, bill detail, admin UX settings.
