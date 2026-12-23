---
date: 2026-12-23
title: Stage 8 qualified subset — Terena political autonomy, optimization, multiplayer and onboarding
summary: >-
  Adds a bounded Terena NPC political-autonomy lane for organic campaign
  endorsements and native bill sponsorship while broad autonomy stays off,
  hardens image uploads, optimizes runtime assets, adds derived-telemetry
  retention, and qualifies the implemented subset of multiplayer, upgrade and
  release operations. Core requested institutions remain unimplemented; see
  docs/rebase/STAGE_8_RELEASE_CANDIDATE.md.
tags: [terena, elections, autonomy, optimization, multiplayer, onboarding]
badges: [minor]
areas: [backend, frontend, engine]
---

## What changed

- Added `terenaPoliticalAutonomyEnabled` (default on for new living worlds) to gate two bounded NPC political lanes without enabling broad NPP autonomy, private banking or economic mechanisms: organic campaign endorsements with scoring, cooldowns and per-candidate/per-election/per-turn caps, and native NPP bill sponsorship for the governing majority and largest opposition.
- NPC campaign endorsements use the existing endorsement store with `source: "npc"` and remain visible to campaign, primary and election enrichment while human-controlled characters are never sampled or represented by an NPC action.
- Fixed long-horizon presidential nomination support so retired or changed NPC endorsers are replaced from current membership before filing closes; the autonomous Terena Assembly ballot count now samples active NPP residents only.
- Hardened `optimizeImage` to validate real raster content against declared MIME, reject SVG uploads, enforce edge/pixel decompression-bomb limits, validate GIFs, apply EXIF rotation and strip metadata before storing WebP.
- Compressed 84 runtime raster assets in place (33,919,512 → 28,124,049 bytes, -17.1%) and added archive-before-delete 720-turn downsample retention for `economicVitalSigns` and `gameHealthSnapshots`.
- Added a server-rendered onboarding "Getting Started" card on the player dashboard using the canonical checklist, made the checklist the default new-player card, added accessible progress semantics and added "Suggested actions" to the player dashboard.
- Extended persistent-world upgrade acceptance to 27 checks covering the autonomy flag, NPC-authored endorsements and retention dry-run; added real-MongoDB multiplayer/security acceptance and documented the resource, deployment, onboarding, parity and balancing reviews.
- This is a qualified subset, not a complete private-beta release candidate: Assembly Floor Leaders and Whips, 21 provincial governors, Assembly committees, ministerial censure, presidential recall, impeachment, emergency authority, active NPC executive/ministerial powers, NPC campaign/party/legislative toolkits and a human Assembly ballot are not implemented yet.
