# Terena accountability policy proposal

Date: 2026-12-23
Branch: `rebase/ahd-integration`

## Purpose

The canonical Constitution sets the main thresholds and principles for presidential recall, impeachment and emergency authority. Several detailed procedures are not specified. This proposal records the conservative choices currently used by the native implementation so the owner can confirm or replace them before private beta.

## Recall

- **Referral:** three fifths of seated Assembly seats must vote for referral, as required by the Constitution. Assembly voting lasts 3 turns.
- **National vote:** after referral, the national vote lasts 6 turns. A strict majority of valid votes removes the President; at least one valid vote is required. Each active NPP and each voting human character counts equally. No population weighting rule is invented.
- **Cooldown:** after retention or a failed referral, a new recall against the same President may not start for 12 turns.
- **Succession:** removal vacates the presidential office and seats the first available constitutional successor as Acting President. A separate special-election trigger after removal is not yet created by the accountability host; the existing presidential vacancy and special-election hosts remain the authority for that step.

## Impeachment

- **Charges:** two thirds of seated Assembly seats must vote to charge. Assembly voting lasts 3 turns.
- **Court judgment:** the charge opens a Constitutional Court case of kind `impeachment` with a manifest ground. A binding Court strike removes the President; any other outcome retains the President.
- **Cooldown:** after retention or a failed charge, a new impeachment against the same President may not start for 12 turns.
- **Scope:** the native host currently targets the President. Article V, Section 3 also refers to other constitutional officers; extending impeachment to ministers, judges, governors and the Speaker remains open.

## Emergency authority

The existing `terenaEmergencyRule` modes define declaration, confirmation, duration, renewal, termination and Court review requirements. Where the Constitution is silent, the host uses these bounded choices:

- Assembly confirmation, extension and termination motions use a strict majority of seated Assembly seats.
- Recall and impeachment Assembly votes allow 3 turns; emergency Assembly motions allow 2 turns.
- A pending emergency expires at the earlier of the confirmation deadline or its initial expiry unless confirmed.
- Confirmation starts a fresh 14-day period. Each approved extension adds the approved days, capped at 30 days per approval.
- The Court receives an expedited `emergency_review` case. A binding strike annuls the emergency.

## Decision requested

Confirm or adjust the national-vote model and weighting, the Assembly motion window lengths and majority rules, the 12-turn retry cooldown, the Acting-President-only succession step after removal, and whether impeachment should cover constitutional officers beyond the President.
