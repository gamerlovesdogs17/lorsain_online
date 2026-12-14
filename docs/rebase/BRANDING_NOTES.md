# Branding notes (R2)

## Player-facing

- `SITE_BRAND` / `SITE_SUBTITLE` in `src/lib/siteMetadata.ts` → **Lorsain** / Republic of Terena.
- Root layout document title and Open Graph `siteName` follow `SITE_BRAND`.
- Many page titles still hardcode `| A House Divided`; migrate gradually to `` `| ${SITE_BRAND}` `` or leave until copy pass (R2–R5). Wiki/legal seed prose that describes upstream history may keep AHD names.

## Must not erase

- PolyForm / Lakeside license and provenance docs (`docs/rebase/UPSTREAM_LICENSE_AND_PROVENANCE.md`).
- Upstream package name `a-house-divided` in `package.json` until a deliberate rename.
- Discord / Patreon / production CDN URLs that still point at AHD hosts — isolate, do not retarget production.

## Visual identity (draft)

See `src/lib/countries/ter/identity.draft.ts` — Valen brass on deep slate. Full chrome/theme pass after `CountryId` `"TER"` wiring.
