# Terena photographic NPC portraits

Status: real-politician photographic pool with permanent source identities and a selective assignment policy, migrated on the disposable owner-testing world and exposed through administrator controls. Generated portraits and the illustrated Terena atlas are retired. No AI-generated images remain in the repository.

## Current pool and permanent identity

- `src/lib/countries/ter/data/photographicPortraitCatalogue.json` holds **256** approved photographs (`TER-P-0001` to `TER-P-0340`, 256 used ids with gaps from failed downloads), each a 480 x 600 WebP under `public/portraits/terena-photo/`.
- Every entry has a permanent `sourceId` (`ahd:<AHD catalogue row id>`) in addition to its `id`, `path`, `sourceUrl`, digest and metadata. The 256 existing ids were mapped back to their unique AHD source row by matching the Commons file title; no existing id, path, digest or source person changed.
- `scripts/rebase/fetch-terena-real-portraits.mjs` allocates new ids append-only from the highest existing number plus one (next: `TER-P-0341`). Gaps and retired ids are never reused. Failed downloads do not consume an id. New candidates are processed in stable AHD id order, so reordering inputs does not move existing ids.
- Existing catalogue entries and assets are never deleted or overwritten by the fetch script. `--refresh` refreshes Commons metadata for new candidates without changing existing entries. New files and the notice are written through temp files and atomic renames, the catalogue is written last, and a failure removes only newly written files.
- The import command in `scripts/rebase/terena-photographic-portraits.ts` requires `sourceId`, rejects duplicate sources and rejects replacing an id with a different source. It no longer deletes unreferenced assets.
- Regression tests in `scripts/rebase/fetch-terena-real-portraits.test.ts` cover source binding, reordered inputs, conflicting or ambiguous sources, append-only allocation, failed downloads, rollback and preservation of existing assets. The dry run reports 256 existing ids preserved, 0 rebound, next id `TER-P-0341` and no writes.
- Licences verified through the Wikimedia Commons API: public domain 51, CC0-1.0 7, CC-BY-4.0 32, CC-BY-3.0 27, CC-BY-2.5 3, CC-BY-2.0 22, CC-BY-SA-4.0 61, CC-BY-SA-3.0 35, CC-BY-SA-2.0 18. Each entry records creator, source URL, licence URL where required, subject name, attribution, `realPoliticianLikeness: true` and `subjectRelease: false`; the catalogue carries the illustrative likeness notice and `public/portraits/terena-photo/NOTICE.txt` lists every photograph.

## Selective portrait policy

- `src/lib/countries/ter/portraits/policy.ts` defines the qualifying opening roles: President, Speaker, ministers, party leaders, Floor Leaders, Whips, committee chairs, chief justice and Constitutional Court justices, governors, mayors, faction chairs, plus the canonical `notable` established politicians.
- Opening seed (`src/lib/countries/ter/seedCanonicalPopulation.ts`) gives photographs only to qualifying opening figures. In the 530-figure roster, 72 hold qualifying leadership roles and 55 are established ordinary figures (`notable`); the other 403 Assembly members stay portraitless. `portraitAtlas.json` and `public/portraits/terena/` were removed.
- Newly generated ordinary NPCs receive no photo (`src/lib/npp/generator.ts` no longer selects a Terena photo at generation). Runtime assignment fills portraits when an NPC enters a qualifying role.
- `reconcileTerenaLeadershipPortraits` reads bounded leadership records only and covers the President, cabinet, Assembly leadership terms, committee chairs, governors, Constitutional Court, national party chairs, provincial party chairs and vice chairs, faction chairs and active candidates in major Terena elections (presidential and Speaker contests). It preserves existing photographic assignments and human records and fills only missing or illustrated paths. It runs every turn in the `terenaNpcParity` phase as a bounded fallback.
- `repairTerenaPortraits` defaults to qualifying officeholders only. The administrator panel has an explicit, unchecked by default, `Include ordinary NPCs` option and the API accepts `includeOrdinary`.
- `applySelectiveTerenaPortraitPolicy` applies the policy to an existing world: qualifying leaders and explicit established opening figures receive photos when missing or illustrated, and other active NPCs lose photographic or illustrated paths. Other avatar paths and human `characters` are never changed.

## Owner-test migration

Verified on a disposable clone (`lorsain-2-dev-terena-portrait-policy-20261224`, since dropped) and then applied to `lorsain-2-dev-terena-owner-test-20261224-v2`:

- Before: 539 active NPCs, 539 photographic, 0 missing, 0 illustrated, 0 portraitless ordinary.
- Qualifying after policy: 263 NPCs (224 current leadership holders across executive, cabinet, Assembly leadership, committees, governors, judiciary, national party, provincial party chairs and vice chairs, faction chairs and major candidates, plus 39 established opening figures not in a current leadership seat).
- Cleared: 276 ordinary NPCs are now portraitless, including the 9 business leaders and non-qualifying Assembly members. Cleared photographic paths were unset on `npps` only.
- After: 539 active NPCs: 263 photographic, 276 missing, 0 illustrated; `qualifyingNpps` 224, `qualifyingMissing` 0, `portraitlessOrdinary` 276, `photographicOrdinary` 39. Reconcile dry run reports 224 holders and 0 missing. A second `apply-policy --apply` reports 0 assigned and 0 cleared (idempotent).
- Human `characters` digest and count (9 characters) were identical before and after. No preserved world was touched.
- Repository contains no generated or illustrated portrait files for Terena.

## Administrator controls

- `GET/POST /api/admin/portraits` guarded by `requireAdmin`; every write requires the full `admin` role and Zod-validated bodies.
- `GET` returns coverage (including qualifying, qualifying missing, portraitless ordinary and photographic ordinary), leadership preview with institution counts, catalogue summary and licence counts. `?portraitId=` and `?nppId=` return provenance.
- `POST` actions: `preview-leadership`, `reconcile-leadership`, `preview-repair`, `repair` (with `replaceIllustrated` and optional `includeOrdinary`), and `replace`. Applied writes create a `terena_portrait_manage` audit entry.
- `/control/world/terena-portraits` (`TerenaPortraitPanel`) shows the selective coverage cards, approved pool, licence counts, leadership preview and repair controls, replacement and provenance lookup.

## Delivery and caching

- Assets are small local static WebP files under `public/`, never stored in MongoDB and never fetched from Wikimedia at runtime.
- `src/lib/images/bypassImageOptimization.ts` bypasses the Next Image Optimization proxy for `/portraits/`. Whatever Avatar component a page uses can lazy-load off-screen photos.

## Remaining gaps

- The pool has 256 photographs; 84 candidate downloads previously failed. Identity stability matters more than reaching a numeric target.
- Provincial party leadership coverage depends on `statePartyOrg` chair and vice chair ids; there is no separate provincial NPP leader collection.
- Reassignment away from a role is not automatic: an NPC who leaves office keeps the assigned photograph, which is intentional identity preservation. Administrators can replace or manually manage photos.
- The public notice is a static file under `public/portraits/terena-photo/NOTICE.txt`; the institutional attribution page is owned by the UI workstream.
- `selectTerenaPhotographicPortrait` still hashes the catalogue version for new picks; persisted assignments never move, so this only affects newly assigned leaders.
