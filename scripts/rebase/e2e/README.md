# Native Terena legislative E2E harness

These scripts verify the native legislative lifecycle and the central HTTP
write fence against an isolated clone of the disposably prepared owner-testing
world. They use the owner-test handoff file created by
`scripts/rebase/prepare-owner-test-world.mts` (ignored, never committed) and
never touch a preserved world.

## Prerequisites

1. A disposable owner-testing clone exists. The default source is
   `lorsain-2-dev-terena-owner-test-20261224-v2`.
2. An isolated production server runs on port 3023 against an E2E database
   cloned by the setup script. Start it with an explicit `MONGODB_URI`; do not
   reuse the ports of the owner applications.
3. The handoff file `.cache/owner-test-handoff.json` holds the account roles and
   password. Only its roles and usernames are used here.

Environment overrides:

| Variable               | Default                                                      |
| ---------------------- | ------------------------------------------------------------ |
| `TERENA_E2E_BASE_URL`  | `http://127.0.0.1:3023`                                      |
| `TERENA_E2E_DB`        | `lorsain-2-dev-terena-processing-internal-alpha-e2e20261224` |
| `TERENA_E2E_MONGO_URI` | `mongodb://127.0.0.1:27018/?replicaSet=rs0`                  |
| `TERENA_E2E_HANDOFF`   | `.cache/owner-test-handoff.json`                             |
| `TERENA_E2E_STATE`     | `.cache/legis-e2e-state.json`                                |
| `TERENA_E2E_RESULT`    | `.cache/legis-fence-e2e-result.json`                         |
| `TERENA_E2E_SOURCE_DB` | `lorsain-2-dev-terena-owner-test-20261224-v2`                |

The setup script refuses any drop target outside the
`lorsain-2-dev-terena-processing-internal-alpha-e2e*` name pattern.

## Sequence

Run from the repository root with the server already running:

```bash
node scripts/rebase/e2e/terena-legis-setup.mjs
node scripts/rebase/e2e/terena-legis-lifecycle.mjs
node scripts/rebase/e2e/terena-legis-veto-override.mjs
node scripts/rebase/e2e/terena-legis-replacement.mjs
node scripts/rebase/e2e/terena-legis-verify.mjs
node scripts/rebase/e2e/terena-legis-write-fence.mjs
```

- `terena-legis-setup.mjs` clones the source, seats the party leader as a human
  Assembly member and the minister as human President, grants the three human
  fixture characters enough action points and national political influence to
  file bills in the disposable clone, aligns the missing Assembly term and
  committee cycle metadata so automatic committee sync does not replace the
  fixture committee seats on the first turn, and enables turns on the clone.
- `terena-legis-lifecycle.mjs` proposes a fiscal bill, records a committee
  amendment, adds a human co-sponsor, runs two native turns so NPCs vote, and
  signs the enrolled bill.
- `terena-legis-veto-override.mjs` passes a second bill, vetoes it, and closes
  the override stage through a native turn. The override fails and policy stays
  on the first law.
- `terena-legis-replacement.mjs` passes and signs a replacement bill. Policy
  moves to `l0`, the prior law is repealed, and one active law remains.
- `terena-legis-verify.mjs` checks the resulting policies, laws, bills,
  committee reviews and votes in MongoDB.
- `terena-legis-write-fence.mjs` sets a reset admission claim, checks that
  representative writes and login return `409 world_reset_in_progress` while
  reads stay available, and confirms writes resume after the claim clears.

The state file is written to `.cache/legis-e2e-state.json`. Delete the E2E
database and any temporary build or server after the run.
