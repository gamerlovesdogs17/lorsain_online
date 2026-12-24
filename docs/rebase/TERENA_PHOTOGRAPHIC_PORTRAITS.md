# Terena photographic NPC portraits

Status: catalogue schema, service, importer and CLI repair tooling implemented. The bundled catalogue holds 8 generated fictional pilot portraits (TER-P-0001 to TER-P-0008). The closed-alpha requirement is real photographs of public officials from sources that permit reuse, not generated portraits. That work is not complete. No administrator portrait UI exists; diagnostic, assignment and replacement commands are CLI only.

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

## Closed-alpha real photograph strategy (not complete)

Inspection of the inherited AHD portrait infrastructure shows:

- `src/data/npp-politician-images.json` contains 1,550 entries across 17 countries (US 255, UK 179, DE 165, JP 163, FR/ES/SE/IE/FI/NG/BR/AT/GR/IT/RU/TR 60 each, CN 68). There are no Terena entries.
- `selectPoliticianImage` returns no portrait for Terena because the catalogue has no TER country entries. New Terena NPPs instead use the 8-image generated pilot through `selectGeneratedPortraitForCountry`, and opening figures keep illustrated atlas art unless a photographic entry is pinned.
- AHD's image route fetches upstream Wikimedia images. Reusing that proxy would add an external runtime dependency and does not, by itself, prove that each image's licence and attribution conditions are met.
- The current bundled catalogue keeps the 8 generated pilot images in active Terena selection. The existing illustrated atlas (`public/portraits/terena`, 200 Notionists files, CC0) also remains active where no photographic entry exists.

Remaining work for the required strategy:

1. Source real photographs of politicians and public officials with verified reuse rights, preferring less recognisable figures. Record creator, licence, licence URL, source URL and attribution for every entry. AHD inclusion alone is not evidence of sufficient rights.
2. Store optimised local WebP files (480 x 600, 15 to 40 KB) with proven attribution and an explicit illustrative-likeness notice. Do not store image binaries in MongoDB.
3. Add Terena catalogue entries and assignment rules for the President, ministers, Justices, Speaker, Floor Leaders, Whips, committee chairs, governors, party and faction leaders and major candidates, plus a bounded ordinary-member selection.
4. Trigger assignment on qualifying office transitions rather than scanning the NPC population each turn, preserve portraits through later career changes and retirement, avoid excessive reuse and never overwrite human portraits.
5. Add a guarded, idempotent migration that removes generated and illustrated Terena assignments, assigns verified photographs and is verified on the disposable owner-testing world.
6. Add administrator-facing coverage diagnosis, missing-leader repair, preview, replacement and provenance inspection in the existing control panel.
7. Remove the 8 generated pilot images and the illustrated Terena avatar fallback from active selection once the real catalogue is usable.

The importer commands above remain the supported path for a licensed set; the generated-pilot provenance family is kept only for the existing pilot records and must not be used for new images.
