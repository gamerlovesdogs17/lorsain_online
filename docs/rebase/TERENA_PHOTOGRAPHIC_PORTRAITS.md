# Terena photographic NPC portraits

Status: real-politician photographic pool implemented, migrated on the disposable owner-testing world, and exposed through administrator controls. The 8 generated pilot portraits and the illustrated Terena atlas are no longer used for native NPC selection. No AI-generated images remain in the repository.

## Current pool

- `src/lib/countries/ter/data/photographicPortraitCatalogue.json` holds **256** approved photographs (`TER-P-0001` to `TER-P-0256`), each a 480 x 600 WebP under `public/portraits/terena-photo/`.
- Licences verified through the Wikimedia Commons API (`extmetadata`): public domain 51, CC0-1.0 7, CC-BY-4.0 32, CC-BY-3.0 27, CC-BY-2.5 3, CC-BY-2.0 22, CC-BY-SA-4.0 61, CC-BY-SA-3.0 35, CC-BY-SA-2.0 18. Entries with usage restrictions, unclear or non-reusable licences, missing creators, or descriptions naming senior executive or party-leader roles were rejected. A deterministic name blocklist removes globally recognisable heads of government and candidates.
- Pool make-up: 180 men, 76 women. Size 9 to 40 KB per image, 31.6 KB average, 7.9 MiB total.
- Each entry records `creator`, `sourceUrl` (the Commons file page), `licence`, `licenceUrl` where required, `subjectName`, `attribution`, `realPoliticianLikeness: true` and `subjectRelease: false` (no subject consent is claimed or fabricated). The catalogue carries an `illustrativeLikenessNotice`: the photographs are illustrative likenesses of real people for fictional Terena characters, and the people pictured do not hold Terena office, endorse any Terena policy or candidate, or associate with the game.
- `public/portraits/terena-photo/NOTICE.txt` is the public notice and attribution list (id, subject, attribution, licence, source URL).

## Reproducible pipeline

`node scripts/rebase/fetch-terena-real-portraits.mjs --limit=330` (options: `--dry-run`, `--refresh`, `--limit=<n>`):

1. Reads the inherited AHD catalogue `src/data/npp-politician-images.json` (1,550 entries, no Terena entries) and removes blocklisted names.
2. Queries the Commons API in batches of 25 with caching in ignored `.cache/terena-commons-metadata.json`, then filters on licence, restrictions, creator, source URL and role descriptions.
3. Downloads accepted thumbnails, crops to 480 x 600 with `sharp` (attention position), steps WebP quality to stay under 40 KB, and writes the catalogue, local assets, `NOTICE.txt` and an ignored import report `.cache/terena-real-portrait-import-report.json`.
4. Removes previous `TER-P-*.webp` assets in the target folder before writing, so catalogue and assets stay in sync.

The first full run built 256 images; 84 candidate downloads failed at the Wikimedia thumbnail host and the pool was kept at 256. A second pass with longer backoff was stopped before completion to preserve the verified pool. Re-run with `--refresh` when refreshing licences or adding entries.

## Schema, selection and retirement of old portraits

- `src/lib/countries/ter/portraits/catalogue.ts` accepts `licensed-photo` and `public-domain-archive` provenance only. Versioned CC-BY and CC-BY-SA licences are supported. The generated fictional family and its licence are rejected.
- Real-photo entries must name the subject, creator and attribution, carry an https source URL, have a licence URL for attribution licences, set `subjectRelease: false` and include an illustrative likeness notice on the catalogue. Fictional or consented photos still require `subjectRelease: true`.
- `resolveTerenaStartingPortrait` now returns a pinned subject photo or a deterministic pool photo. It never falls back to `/portraits/terena/` illustrated art. `seedCanonicalPopulation` still reads `portraitAtlas.json` for figure ids but the legacy paths are ignored.
- `selectGeneratedPortraitForCountry` now selects only from the real pool. `src/lib/npp/generator.ts` stops at that selection for Terena, with no inherited AHD fallback and no illustrated fallback. Ordinary characters without a photo can show initials through `Avatar`.
- `approvedTerenaPhotographicPortraits` only serves approved entries. `selectTerenaPhotographicPortrait` accepts a usage map and picks the least-used portrait within the matching gender, which keeps reuse balanced.
- Legacy illustrated files under `public/portraits/terena/` and `portraitAtlas.json` still exist on disk but are not selected by any Terena NPC path.

## Assignment and migration

- Bulk maintenance uses `assignMissingTerenaPortraits`, `assignTerenaPhotographicPortraits` (`missing`, `missing-and-illustrated`, `all-non-human`) and `repairTerenaPortraits`. Only the `npps` collection is written; human `characters`, uploads and other worlds are never read or changed. Existing photographic assignments are preserved and every assignment counts current pool usage.
- Bounded leadership reconciliation (`reconcileTerenaLeadershipPortraits`) runs every fourth turn inside the `terenaNpcParity` phase and is also available from the CLI and admin panel. It reads only seated leadership records (President, Constitutional Court Justices, Governors, Speaker, cabinet members, committee chairs, active Floor Leaders and Whips, party chairs and caucus chairs) and fills missing or illustrated NPC avatars. It does not scan ordinary NPCs unless a qualifying leader needs a portrait. Assigned photos stay on the NPP through later career changes and retirement because they are stored in `avatarUrl`.
- The `terena-photographic-portraits.ts` CLI (`validate`, `import`, `diagnose`, `assign`, `assign-existing`, `migrate`, `reconcile`, `repair`, `replace`) is dry-run unless `--apply` is passed and only connects to local `rs0` databases named `lorsain-2-dev-terena-*`.

Migration verification on a disposable clone of `lorsain-2-dev-terena-owner-test-20261224-v2`:

- Before: 539 active NPCs: 339 missing portraits and 200 illustrated paths, 0 photographic; 256 approved pool entries.
- Dry run: 539 scanned, 0 assigned. Apply: 539 assigned, 0 skipped. Coverage after: 539 photographic, 0 missing, 0 illustrated.
- Second apply: 0 scanned, 0 assigned (idempotent). Human `characters` avatar records unchanged. 256 distinct photos in use, maximum reuse 4 across 539 active NPCs.
- The same safe CLI was then applied to the live owner-testing database after clone verification: all 539 active NPCs now use photographic paths. The clone database was dropped.
- After the final production rebuild, port 3019 served the owner-testing world on the new code: the local asset returned `200 image/webp`, `/assembly` referenced 244 distinct photographic portraits, `/control/world/terena-portraits` displayed 539 photographic, 0 missing, 0 illustrated and a 256-photo approved pool, and a signed-in browser run logged no console, page or HTTP errors (`docs/rebase/evidence/terena-browser-interactions-20261224.json`).

## Administrator controls

- New admin API `GET/POST /api/admin/portraits` guarded by `requireAdmin`; every write action also requires the full `admin` role. Request bodies are validated with Zod.
- `GET` returns coverage, leadership preview, catalogue summary and licence counts. `GET ?portraitId=TER-P-0001` returns photo provenance; `GET ?nppId=<id>` returns the NPC portrait and matching provenance.
- `POST` actions: `preview-leadership`, `reconcile-leadership`, `preview-repair`, `repair` (optional `replaceIllustrated`) and `replace` (`nppId`, `portraitId`). Applied writes create a `terena_portrait_manage` admin audit log entry.
- New control-panel tool `/control/world/terena-portraits` (`TerenaPortraitPanel`) shows coverage, approved pool and licence counts, leadership preview, preview and apply buttons, per-NPC replacement and provenance inspection. Preview calls do not write or audit.

## Delivery and caching

- Assets are small local static WebP files under `public/`, never stored in MongoDB and never fetched from Wikimedia at runtime.
- `src/lib/images/bypassImageOptimization.ts` bypasses the Next Image Optimization proxy for `/portraits/` so pre-sized files are delivered directly. `Avatar` uses `next/image` fill sizing, which lazy-loads off-screen portraits by default.
- Attribution remains recorded per entry even though portrait ids and paths are opaque.

## Checks run

- `npx vitest run src/lib/countries/ter/portraits src/app/api/admin/portraits/route.test.ts src/lib/staff/panelRegistry.test.ts`: 4 files, 110 tests passed (catalogue 9, service 7, admin portrait route 6 including authorization, panel registry parity).
- `npx tsx scripts/rebase/terena-photographic-portraits.ts validate`: 256 entries valid.
- `npm run typecheck`: all partitions exit 0.
- ESLint on changed portrait, admin, panel, registry, generator and election files: 0 errors (1 existing-pattern `react-hooks/set-state-in-effect` warning in the panel).

## Remaining gaps

- Pool is at the lower end of the 250 to 350 target; 84 candidate downloads failed and were not retried to completion.
- Major election candidates are not yet included in the bounded leadership reconciliation.
- Only a static public notice exists; there is no dedicated player-facing attribution page and no image-licence re-verification job.
- Legacy illustrated Terena files and `portraitAtlas.json` remain in the tree unused; they can be removed after confirming no remaining references.
- The admin panel and portrait coverage are verified in a browser; most roster tables (`/parties`, `/assembly/committees`, `/court`) still show names without portraits, and only bill-author cards visibly render photos among the checked pages.
