# Phase 5D acceptance checklist

Local isolated QA completed against `lorsain_phase5d` + production `next start` (no production deploy).

## First-time player workflows (14)

Automated public-surface coverage via `pnpm qa:phase5d-workflows` (18 checks PASS). Remaining auth-gated steps need a signed-in session:

1. Land on `/` — brand, era, Register/Login, Assembly composition, developments, tutorial overlay.
2. Register (open/invite/closed modes behave correctly).
3. Sign in — split auth desktop; form-first mobile.
4. Create politician — numbered steps; sticky checklist; **interactive geography map** (21/48).
5. Agenda HQ — politician name (not username); no `TERENA_2028`; days labeled correctly; tutorial auto.
6. Global search finds politician / party / constituency / bill.
7. Player menu — view politician, settings, sign out.
8. Join/browse parties — table shows chair and stances; party detail portraits.
9. Open Assembly — leadership strip + hemicycle + bills subnav.
10. Open a bill — institutional banner; plain-language provisions.
11. Elections — national cycle lists all constituency races; stage + deadlines; map→race.
12. Campaign page reachable for a home constituency race (portraits on candidates).
13. Messages compose — searchable picker with portraits; deep-link `?to=slug` works.
14. Help handbook + **Replay tutorial**.

## Structural

- [x] 48 constituency races reachable for an open national cycle (map, table, integrity test).
- [x] Admin UX settings / registration metadata use locked worker-safe merge.
- [x] Pending portraits stay private; approved portraits wired across shell/party/cabinet/campaign/messages.
- [x] Relocation updates home only; no seat transfer; penalty off by default; enabled path applies bounded haircut.

## Screenshots

Fresh desktop + mobile captures in `docs/qa/phase5d/screenshots/` (32 files). Reference images under `references/` are inspiration only.
