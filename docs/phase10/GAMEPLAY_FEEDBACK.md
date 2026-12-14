# Gameplay feedback patterns (Phase 10)

## Principle

Never show only “Action successful.” Name the action and the observable consequence. Prefer authoritative API fields (`remainingActions`, `resources`, standing deltas, directive status). Do not invent poll shifts or hidden NPC thresholds.

## Shared pattern

1. **Identity** — catalogue label of the action  
2. **Outcome** — what was recorded  
3. **Resources** — AP remaining; funds/volunteers when applicable  
4. **Standing / effect category** — only if the server returns it  
5. **Next step** — implied by remaining allowance or linked desk  

## Implemented surfaces

| Action | Feedback |
| --- | --- |
| Political organize | `{Label} recorded. Recognition now N. X actions remain this month.` |
| IG endorsement request | Endorsed / declined / recorded with campaign or profile implication |
| Campaign actions | `{Label} recorded.` + funds delta + volunteers delta + effect summary + AP remaining |
| Ministerial directive | Setting changed + portfolio + remaining actions + implementation note |

## Evidence

- Organizing: `visual-evidence/walkthroughs/02-organize-after-feedback.png` (status: Constituency outreach recorded…)  
- Campaign: `visual-evidence/walkthroughs/04-campaign-action-after.png` (AP 5→4, ledger entry)  

## Avoid

Exposing hidden NPC thresholds, exact ballot math, or promising future polling gains when the sim only applied differentiated campaign effects.
