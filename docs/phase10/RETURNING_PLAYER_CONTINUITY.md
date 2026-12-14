# Returning-player continuity

## Problem

Simulation ticks (bills, NPC decisions, goals) advanced while the agenda “since you were away” surface mostly repeated unread messages — presentation lag, not empty simulation.

## Approach

`buildPoliticalDigest` (`apps/web/src/lib/political-digest.ts`) builds a public digest from:

- Remaining monthly action allowance
- Recent legislative introductions / active bills
- Public audit events (leadership, cabinet, agendas, elections)
- Grouped endorsement counts

Wired into agenda **Since you were away** with Chronicle link-through. Featured high-priority opportunity promoted above the checklist.

## Explicitly excluded

- NPC private goals / decision logs / profile counts
- Fabricated personal impact without authoritative association

## Evidence

Repeat Feb→March (or equivalent) advance on `lorsain_phase10` and capture before/after agenda + Chronicle under production `next start`.
