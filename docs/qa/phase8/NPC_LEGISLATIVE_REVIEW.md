# Phase 8 — NPC legislative behavior review

**Decision date:** 2026-12-13  
**Scope:** `maxActiveBills` and `forceProposal` after launched-world certification.

## Summary decision

| Knob | Final production behavior | Rationale |
| --- | --- | --- |
| Autonomous NPC active-bill cap | **10** (restored) | Original throttle; prevents NPC docket crowding player bills |
| `forceProposal` | **Explicit opt-in only** (`opts.forceProposal === true`) | Integrity/scripted intros; never implied by title alone |
| Worker autonomy | Calls `npcIntroducePriorityBill` **without** title or `forceProposal` | Propensity + cap remain in force |

## 2.1 Active bill limit

**Original (10):** Limits concurrent non-terminal bills considered when NPCs choose whether to introduce. At most one autonomous intro attempt per worker poll (`NPC_BILL_INITIATION_CHANCE`, default 0.08).

**Temporary (48):** Raised during certification because a shared polluted launch DB plus stochastic propensity made scripted intro flaky. That was a **test environment** problem, not evidence that 420-seat Assembly gameplay needs 48 open NPC bills.

**Final:** Revert to **10** for production. Integrity tests now withdraw excess open bills before scripted intro and pass `forceProposal: true` when a deterministic proposal is required.

**Gameplay notes:**

- Human introduce remains gated by eligibility / pause / office — not by this NPC cap.
- Cap counts open chamber bills (any sponsor) when choosing NPC intro — keeps the docket manageable.
- Performance: lower concurrent open bills reduces ballot/resolution work per tick.

## 2.2 Forced proposals

**Call sites:**

| Caller | Passes `forceProposal`? | Passes title? |
| --- | --- | --- |
| `apps/sim-worker` autonomous intro | No | No |
| `executive.integrity.test.ts` scripted intro | **Yes** | Yes (label only) |
| Public player APIs | No path | N/A |

`chooseNpcIntroduce({ forceProposal })` skips only the stochastic propensity roll. It still respects:

- `maxActiveBills`
- Open provision / title dedupe
- Constitutionality of proposal options
- Downstream `introduceBill` eligibility / pause gates

**Security:** No public HTTP command exposes `forceProposal`. Titles alone no longer force.

## 2.3 Regression evidence

- Unit: `npc-introduce.test.ts` — cap skip, force bypass, low-propensity refusals without force.
- Integrity (launched, sequential, two runs): **50/50** including NPC priority intro with explicit force + docket cleanup.
- Worker path unchanged: random chance → pick initiator → introduce without force.

## What we did not do

- Did not keep 48 as production balance merely to green a polluted suite.
- Did not invent a public “force bill” command.
- Did not weaken pause / eligibility gates for NPC intro.
