# Terena photographic NPC portraits

Status: foundations implemented; the licensed photographic pool is still empty.

## Current state

- `public/portraits/terena` holds 200 illustrated portrait files from the earlier Notionists atlas (CC0 1.0). `public/portraits/terena/NOTICE.txt` and `src/lib/countries/ter/data/portraitAtlas.json` record the source revision and digests.
- The starting Terena cast has 530 figures. 200 carry an atlas portrait; generated Terena NPPs currently have no portrait pool of their own.
- `src/lib/countries/ter/data/photographicPortraitCatalogue.json` is a valid empty catalogue (`status: "empty"`). No photograph may be added until its licence, source, creator and subject consent pass the import checks.

## Hard rules

- No AI-generated imagery. Entries may only name `licensed-photo` or `public-domain-archive` provenance.
- No recognisable real politicians. `realPoliticianLikeness` must be `false`.
- `subjectRelease` must confirm that the photographed person consented to fictional political use. A stock or Commons licence alone is not enough for a face used as a fictional politician.
- Allowed licences are `CC0-1.0`, `public-domain`, `CC-BY-4.0`, `CC-BY-SA-4.0` and `licensed-commercial`. Attribution licences need a `licenceUrl`. Record creator and source URL for every file.
- Do not overwrite human character portraits. This workstream only reads and writes Terena NPP `avatarUrl` fields.

## Catalogue and assignment

- `src/lib/countries/ter/portraits/catalogue.ts` holds the pure validation and deterministic selection rules. Portrait ids use `TER-P-0001` style and paths use `/portraits/terena-photo/<id>.webp`.
- Files are WebP at 480 x 600 pixels, target at most 120 KB each. Duplicate ids, paths, digests and approved subject bindings are rejected.
- `selectTerenaGeneratedPortrait(seed, gender)` selects from the approved pool with a stable hash. Once `avatarUrl` is saved on an NPP it stays fixed when the catalogue grows. A canonical figure can be bound with `subjectId`; `resolveTerenaStartingPortrait` then prefers the photograph over the illustrated fallback.
- `assignMissingTerenaPortraits` fills only missing NPP avatars. Existing values are kept.
- `replaceTerenaPortrait` replaces one NPP avatar with an approved catalogue id.
- `diagnoseTerenaPortraitCoverage` reports active Terena NPP counts by portrait source and shows catalogue problems.

## Tools

`npx tsx scripts/rebase/terena-photographic-portraits.ts` commands:

- `validate`: checks the catalogue manifest, asset existence, byte counts, SHA-256 digests and WebP dimensions.
- `import --manifest=<file> --source-dir=<folder> [--replace]`: validates a signed-off import list, resizes each source to 480 x 600 WebP, enforces the file limit, computes metadata and writes the catalogue. The manifest needs `id`, `sourceFile`, `gender`, `ageBand`, `licence`, `creator`, `sourceUrl`, `provenance`, `subjectRelease`, `realPoliticianLikeness`, `approved`, plus attribution or approval fields when applicable.
- `diagnose --database=lorsain-2-dev-terena-<suffix>`: read-only coverage read on a local disposable world.
- `assign --database=<name> [--apply]`: dry-run unless `--apply`; assigns missing NPP portraits from the approved pool.
- `replace --database=<name> --npp-id=<ObjectId> --portrait-id=<TER-P-0001> [--apply]`: dry-run unless `--apply`.

## What is still blocked

The brief asks for about 600 or more photographic portraits. That needs an owner-approved source of licensed photographs with subject consent, or an explicitly authorised paid/licensed photo acquisition. This repository cannot meet that target without such a source; no images were generated or downloaded here. Until the catalogue has approved entries, the service leaves existing illustrated Terena avatars in place and generated Terena NPPs without an avatar from this pool.
