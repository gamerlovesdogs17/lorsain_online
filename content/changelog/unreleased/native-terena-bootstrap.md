---
date: 2026-12-17
title: Initialize isolated Terena development worlds through native bootstrap
summary: >-
  Developers can initialize an isolated Terena world through the native bootstrap.
  Turn processing and player admission stay closed until their remaining contracts are qualified.
# Free text. What the change was about: economy, elections, balance, corporations.
tags: [terena, bootstrap, development]
# How big this change is, which sets how it is grouped in the release post.
# One of: major | minor | patch | hotfix
badges: [minor]
# Which part of the codebase moved. Any of: backend | frontend | fullstack | engine
areas: [backend, engine]
---

## What changed

- Add explicit development dataset and roster qualification without shipping the 2028 preset.
- Initialize native political, economic, resource and public infrastructure records in a paused local world, with rollback and replay checks.
- Exclude other countries through native presence markers and retain the separate 2027 fallback.
- Keep private banking, ordinary player admission and unqualified complete turns closed.
