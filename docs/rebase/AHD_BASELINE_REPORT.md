# AHD baseline report

## Pin

See `UPSTREAM_LICENSE_AND_PROVENANCE.md` — SHA `2eea854f2ba4f40046a0a5a8e8f91dc6dafa6995`.

## Goal

Run unmodified upstream AHD locally before Terena adaptations (Milestone R1).

## Status

| Step | Status |
| --- | --- |
| Source on `rebase/ahd-integration` | Done |
| `upstream/ahd-original` pushed | Done |
| Local MongoDB | In progress (installing / configuring) |
| `npm ci` | Pending |
| `bootstrap:full` | Pending |
| `npm run dev` + screenshots | Pending |
| Upstream test/build record | Pending |

## Reproduction (target)

Documented in `LOCAL_STARTUP_GUIDE.md`. Update this file with exact commands, exit codes, failures, and evidence paths when the baseline is live.

## Known environment notes

- Windows host; Docker not available in PATH at R0 inspection.
- MongoDB Server via winget intended for isolated local use.
- V1 embedded Postgres processes stopped when clearing leftover `.data/`.
