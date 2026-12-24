# Terena photographic NPC portraits

Status: catalogue schema, service, importer and repair tooling implemented. The bundled catalogue holds 8 generated fictional pilot portraits (TER-P-0001 to TER-P-0008) and still needs a larger batch to reach the target of about 600.

## Current state

- `public/portraits/terena` holds 200 illustrated portrait files from the Notionists atlas (CC0 1.0). `public/portraits/terena/NOTICE.txt` records its source.
- `src/lib/countries/ter/data/photographicPortraitCatalogue.json` is an approved catalogue with 8 generated fictional portraits. Each is 480 x 600 WebP, between 24 and 39 KB.
- The starting Terena cast has 530 figures. Once photographic entries exist, generated Terena NPPs select from the approved pool and keep the saved `avatarUrl`. The 539 active NPCs in the owner-testing world have no photographic assignment yet; run the `repair` command against that disposable world to fill them.
- The original development brief permits appropriately generated fictional photographic portraits. Records must be honest: generated entries use `provenance: "generated-fictional"` and `licence: "generated-fictional-work"`, name the generator in `generatedWith`, record `generatedAt`, omit a fake `sourceUrl`, and set `subjectRelease: false` because no real subject exists. They never claim consent, a photographer or a real-person likeness.

## Rules

- Two provenance families are supported. `licensed-photo` and `public-domain-archive` entries need a named creator, an https `sourceUrl`, a real subject release confirming consent for fictional political use, an allowed photographic licence (`CC0-1.0`, `public-domain`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `licensed-commercial`) and a `licenceUrl` where attribution applies. `generated-fictional` entries need the generated licence, `generatedWith`, `generatedAt` and `subjectRelease: false`. Mixing fields from the two families is rejected.
- `realPoliticianLikeness` must always be `false`. Do not submit a real politician, celebrity or other identifiable person, and do not write a consent or licence claim that does not exist.
- Portrait ids use `TER-P-0001` style. Paths use `/portraits/terena-photo/<id>.webp`. Duplicate ids, paths, digests and approved subject bindings are rejected.
- Images are 480 x 600 WebP. The importer targets 15 to 40 KB by stepping WebP quality from 92 down. The hard validation limit is 120 KB.
- Only Terena NPP `avatarUrl` fields are written. Human character portraits are in the `characters` collection and are never read or changed by portrait maintenance.

## Selection, assignment and reserve NPCs

- `selectTerenaPhotographicPortrait` hashes a stable seed into the approved pool and narrows by gender when possible. A saved `avatarUrl` keeps its original assignment when the catalogue grows, giving historical continuity. A canonical figure can be pinned with `subjectId`.
- `assignMissingTerenaPortraits` fills only NPCs with no avatar. `assignTerenaPhotographicPortraits` supports `missing`, `missing-and-illustrated` and `all-non-human` modes. It never touches human characters. `includeRetired` lets administrators also fill retired reserve NPCs; by default active NPCs are filled first.
- `replaceTerenaPortrait` replaces one NPC portrait with an approved catalogue id. `repairTerenaPortraits` runs the missing pass, optionally replaces illustrated atlas art, and returns before and after coverage. `reservePool` counts approved entries that are not pinned to a canonical subject and remain open for generated or reserve NPCs.
- Future NPC generation calls `selectGeneratedPortraitForCountry` and persists the selected path.

## Commands

`npx tsx scripts/rebase/terena-photographic-portraits.ts`:

- `validate`: checks the manifest, asset existence, byte counts, SHA-256 digests and WebP dimensions.
- `import --manifest=<file> --source-dir=<folder> [--replace] [--version=<v>]`: prepares, optimises and validates every row in memory before any asset is written. Files are written through temp names and renamed; any failure removes new files and restores replaced files, and the catalogue is replaced atomically. Duplicate manifest ids are rejected. `--replace` is required to update an existing id.
- `diagnose --database=lorsain-2-dev-terena-<suffix>`: read-only coverage summary.
- `assign --database=<name> [--apply]`: fill NPCs with no avatar.
- `assign-existing --database=<name> [--apply] [--include-retired] [--limit=<n>]`: replace missing and illustrated NPC avatars (alias: `migrate`).
- `repair --database=<name> [--apply] [--replace-illustrated] [--include-retired]`: administrator repair pass with before and after coverage.
- `replace --database=<name> --npp-id=<ObjectId> --portrait-id=<TER-P-0001> [--apply]`: dry-run unless `--apply`.

Maintenance commands only connect to a local `rs0` primary and require a disposable `lorsain-2-dev-terena-*` database name.

## Reaching about 600 portraits

The current session used the Freebuff `generate_image` tool, which returns one 880 x 1184 image per call. Producing 600 images would need 600 calls and is not practical in one execution session. No batch generator, licensed photo archive or paid service with authorised access was available in the workspace. The 8-file pilot proves the schema, generated provenance, WebP compression and import path; it is not a complete 600-portrait pool.

To reach about 600:

1. **Generated batch:** run an approved image generator under an account whose terms allow use of the output in this repository. Generate diverse fictional headshots with varied ages, genders and backgrounds, store them in a temporary folder outside the repository, write a manifest with `provenance: "generated-fictional"`, `licence: "generated-fictional-work"`, `subjectRelease: false`, the true generator name and date, and omit `sourceUrl`. Import with the command above; the importer compresses to the 15 to 40 KB target. Review every face for accidental resemblance to a real person before approval.
2. **Licensed photographs:** collect model-released photographs or public-domain archive portraits with confirmed consent for fictional political use. Record the photographer, licence, licence URL and source URL, and set `subjectRelease: true` only when a real release exists. Import with the same command.

Both paths produce the same catalogue format. A script can drive either generator or downloader to produce the manifest, then run the importer once per batch of about 50 images. Do not claim the pool is complete until `validate` passes and the catalogue has the required count.
