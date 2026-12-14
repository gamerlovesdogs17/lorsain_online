# Phase 9 — Campaign finance certification

**Status:** Authoritative funds/volunteers exist and are spent; not fully balance-certified across seeds.

## Model

| Resource | Source | Spend / use |
| --- | --- | --- |
| Funds | `fundraise` (boosted by recognition + party influence) | `advertise` intensity |
| Volunteers | `canvass` / `rally` / `regional_tour` | Amplify canvass/rally intensity without depleting |

Tables: `campaign_resources` (per election × politician). Soft caps in `campaign-resources.ts`.

## Integrity

- Updates inside campaign action transaction with idempotency key on `campaign_action_log`
- Advertise cannot spend below zero (cost gated)
- Yields apply after spend so same-tick farm still soft-caps
- Interest-group endorsements multiply intensity (bounded ≤ 1.25)

## Geographic targeting

Assembly races remain constituency-scoped electorates. Targeting adjusts **intensity** for home vs regional vs national and optional voter-bloc presence — it does not invent a second national electorate for Assembly contests.

## Remaining

- Explicit campaign transaction ledger UI (history beyond action log payload)
- Differentiated issue/turnout effects beyond intensity
- Multi-seed strategy balance report with real elections
