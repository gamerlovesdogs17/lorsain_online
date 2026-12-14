# Gameplay feedback patterns (Phase 10)

## Principle

Never show only “Action successful.” Name the action and the authoritative consequence. Prefer API fields (`standing`, `recognitionScore`, `remainingActions`, `resources`). Do not invent poll shifts.

## Organizing feedback fix

**Defect:** Walkthrough reported `Recognition now 0` while the desk showed 12%→14%.

**Cause:** Client used `Math.round(recognitionScore)` on a **0–1** composite. `Math.round(0.14) === 0`.

**Fix:** Report percentage-point deltas from standing metrics:

```text
Constituency outreach completed. Recognition +1 pp → 15%.
Constituency familiarity +5 pp → 25%. Overall standing +3 pp → 18%.
3 actions remain this month.
```

Regression: `apps/web/src/components/agenda/organizing-feedback.test.ts`.

Evidence: `visual-evidence/action-feedback/`.

## Action labels

Organizing and campaign buttons use the **action name** with cost as secondary text (`· 1 AP`), not bare `1 AP` / `Run`.

## Surfaces

| Action | Feedback |
| --- | --- |
| Political organize | Label + pp deltas + remaining AP |
| IG endorsement | Endorsed / declined / recorded |
| Campaign actions | Label + funds/volunteers deltas + effect summary + AP |
| Ministerial directive | Setting + portfolio + remaining AP |
