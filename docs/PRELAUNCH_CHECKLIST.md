# Pre-launch checklist (Phase 5D RC)

Migrations through `0017_phase5c_nomination_contests` required before deploy. Worker must not advance while `officialStartedAt` is unset (awaiting launch). Phase 5D UX RC: see `docs/PHASE5D_COMPLETION_REPORT.md` and `docs/qa/phase5d/ACCEPTANCE.md`.

## Before deploy

- [ ] Review this SHA on GitHub
- [ ] World is paused or awaiting official launch
- [ ] Backup / snapshot Postgres
- [ ] Migrations `0014_phase5c_opinion`, `0015_phase5c_polling_platforms`, `0016_phase5c_npc_agents`, `0017_phase5c_nomination_contests` ready
- [ ] Stakeholder review of Phase 5D UX RC (no calendar start yet)

## Deploy (manual)

- [ ] Deploy web service from approved commit
- [ ] Deploy sim-worker from the same commit
- [ ] Confirm `AUTH_DEV_AUTO_VERIFY` unset in production
- [ ] Confirm no auto-deploy hooks fire unexpected updates

## Hosted smoke

- [ ] Public status distinguishes awaiting_launch / paused / running / unverified
- [ ] Worker heartbeat updates within ~2 minutes while worker runs
- [ ] Open registration works without invite token
- [ ] Create politician → join party → faction → set issue positions
- [ ] Shell shows politician name (not username); global search works
- [ ] Elections national cycle lists all constituency races (not capped at 20)
- [ ] `/history`, `/issues`, `/elections/polling`, `/statistics` load
- [ ] Charts show series with axes; debt displays in trillion marks
- [ ] Endorsement and statement publish succeed
- [ ] Admin pause/resume preserves calendar; NPCs idle while paused
- [ ] Admin UX settings (portrait mode / relocation flag) persist after heartbeat
- [ ] NPC bill cleanup remains preview until explicitly confirmed

## Do not

- [ ] Unpause / official start until smoke passes
- [ ] Invite external players yet
- [ ] Raise Render plans above the $25 ceiling without approval
- [ ] Rewind or wipe production history
