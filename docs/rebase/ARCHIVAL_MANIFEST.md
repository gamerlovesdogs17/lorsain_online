# Archival manifest — Lorsain V1

## Verified revisions (2026-12-14)

| Ref                   | Full SHA                      | Notes                                                            |
| --------------------- | ----------------------------- | ---------------------------------------------------------------- |
| Default remote branch | `master` → `origin/master`    | `6967fa3c54faa224879d9f532f057522b989494f` (merge PR #2 phase10) |
| Phase 10 tip          | `phase10/political-immersion` | `c2a1c92a099516d7933bd413d6fdce4df70e3e98`                       |
| Archive branch        | `archive/lorsain-master-v1`   | Points at `6967fa3…`                                             |
| Archive branch        | `archive/lorsain-phase10-v1`  | Points at `c2a1c92…`                                             |
| Annotated tag         | `archive-lorsain-master-v1`   | Same as master archive                                           |
| Annotated tag         | `archive-lorsain-phase10-v1`  | Same as phase10 archive                                          |

`git merge-base origin/master origin/phase10/political-immersion` = `c2a1c92…` (phase10 tip is an ancestor of the master merge commit).

## Local recoverable backup

| Artifact                                                           | Path                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Git bundle                                                         | `C:\Users\zydlo\OneDrive\Desktop\lorsain-v1-archive\lorsain-v1-archive.bundle` |
| Working-tree leftovers (untracked V1 dirs moved off rebase branch) | `C:\Users\zydlo\OneDrive\Desktop\lorsain-v1-archive\working-tree-leftovers-*`  |
| Phase 10 evidence zips                                             | Desktop `lorsain-phase10-*-review.zip` (not in Git)                            |

Restore example:

```bash
git clone lorsain-v1-archive.bundle lorsain-v1-restored
cd lorsain-v1-restored
git checkout archive/lorsain-phase10-v1
```

## Preserved content classes

Source, migrations, Terena content, parties, issues, constitution, geography/maps, portraits, statistics, sim config, gameplay docs, tests, visual evidence, `render.yaml` references — all recoverable from archival branches/tags/bundle.

**Not archived into Git:** production DB dumps, `.env` secrets, live invitations.

## Checkout verification

```text
git rev-parse archive/lorsain-master-v1   # 6967fa3c…
git rev-parse archive/lorsain-phase10-v1  # c2a1c92a…
git log -1 --oneline archive/lorsain-phase10-v1
```
