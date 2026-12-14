# Branding notes (R2)

## Player-facing

- `SITE_BRAND` / `SITE_SUBTITLE` in `src/lib/siteBrand.ts` (re-exported by `siteMetadata.ts`) → **Lorsain** / Republic of Terena.
- Root layout document title and Open Graph `siteName` follow `SITE_BRAND`.
- Many page titles still hardcode `| A House Divided`; migrate gradually to `` `| ${SITE_BRAND}` `` or leave until copy pass (R2–R5). Wiki/legal seed prose that describes upstream history may keep AHD names.

## Must not erase

- PolyForm / Lakeside license and provenance docs (`docs/rebase/UPSTREAM_LICENSE_AND_PROVENANCE.md`).
- Upstream package name `a-house-divided` in `package.json` until a deliberate rename.
- Discord / Patreon / production CDN URLs that still point at AHD hosts — isolate, do not retarget production.

## Approved product mark

The Concept B hemicycle is recovered byte-for-byte from Phase 10 commit `c2a1c92a099516d7933bd413d6fdce4df70e3e98`. `scripts/rebase/recover-brand-assets.mjs --check` verifies the provenance of six local assets: the product SVG, install icons, automatic Next favicons and handmade Terena seal.

The shell and social-card logos use local Lorsain assets. The web app manifest uses Lorsain and the approved 192/512 pixel icons. German authentication product names match the English rebrand. The landing attribution in both languages identifies an independent, noncommercial adaptation and credits A House Divided and Lakeside Games.

The broader upstream art catalog, fonts, account integrations, marketing copy and theme palette have not been comprehensively replaced. No new imagery is generated. Preserve the AHD layouts and all required notices.

## Approved canonical portraits

`scripts/rebase/recover-terena-portraits.py` restores the 200 approved DiceBear Notionists portraits from the pinned Phase 10 atlas without regenerating them. Each asset is checked by canonical id, name and SHA-256. `--check` verifies the local images, manifest and notice against that archive. The artwork is by Zoish under CC0 1.0; the archived generator version is recorded without adding a dependency.

Only the 200 matching NPPs receive these local portrait URLs. The remaining 330 use the native fallback. Seed replay preserves existing custom avatar URLs; it never overwrites them. No AI portrait, real-person likeness or external image service is introduced. The cabinet executive surface uses the recovered handmade Terena seal and its own country palette.
