# Imagery attribution & audit register

**Policy (Phase 5E correction):** No AI-generated visual assets may ship as developer-supplied website imagery. Allowed sources: properly licensed real-world photography (atmospheric only), manually designed vectors, canonical Terena maps, original institutional insignia, party logos/banners, player-uploaded portraits, and political charts / election visualizations.

Real-world photos establish mood only. They must **never** be captioned or alt-texted as locations in Terena.

Public credits page: `/credits/imagery`

---

## Audit summary (2026-12-12)

| Asset path | Kind | Origin | License | Verdict |
|------------|------|--------|---------|---------|
| `apps/web/public/imagery/atmosphere-civic-river.jpg` | Photo | Wikimedia Commons — Laurens R. Krol | CC BY 4.0 | **Keep** |
| `apps/web/public/imagery/atmosphere-parliament-day.jpg` | Photo | Wikimedia Commons — C.Stadler/Bwag | CC BY-SA 4.0 | **Keep** |
| `apps/web/public/imagery/atmosphere-legislature.jpg` | Photo | Wikimedia Commons — Diliff | CC BY-SA 2.5 | **Keep** |
| `apps/web/public/imagery/atmosphere-parliament-night.jpg` | Photo | Wikimedia Commons — Gabrielinfante92 | CC BY-SA 4.0 | **Keep** |
| `apps/web/public/imagery/terena-seal.svg` | Vector | Manually designed for Lorsain Online | Original | **Keep** |
| `apps/web/public/imagery/valen-skyline-hero.jpg` | Photo (AI) | Prior Phase 5E generated asset | Unverifiable / AI | **Removed** |
| `apps/web/public/imagery/assembly-banner.jpg` | Photo (AI) | Prior Phase 5E generated asset | Unverifiable / AI | **Removed** |
| `apps/web/public/imagery/executive-banner.jpg` | Photo (AI) | Prior Phase 5E generated asset | Unverifiable / AI | **Removed** |
| `apps/web/public/imagery/auth-campaign.jpg` | Photo (AI) | Prior Phase 5E generated asset | Unverifiable / AI | **Removed** |
| `packages/content/terena/*.geojson` + generated map paths | Map | Canonical Terena geography | Project content | **Keep** |
| Party logos / banners under object storage keys | Branding | Player / admin upload | User-supplied | **Keep** (not developer stock art) |
| Politician portraits | Portrait | Player upload + moderation | User-supplied | **Keep** |
| Hemicycle / choropleth / charts | Visualization | App-rendered from live data | N/A | **Keep** |

No other raster assets remain under `apps/web/public` outside `imagery/` (QA screenshots live under `docs/qa/` and are not shipped site assets).

---

## Licensed photography detail

### atmosphere-civic-river.jpg

- **Use:** Homepage hero background; optional home institutional banner.
- **Commons file:** [2016-10-14 Hungary, Budapest DSC 0047 DxO.jpg](https://commons.wikimedia.org/wiki/File:2016-10-14_Hungary,_Budapest_DSC_0047_DxO.jpg)
- **Author:** Laurens R. Krol
- **License:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Note:** Atmospheric civic riverfront / parliament silhouette. Not identified as Valen or any Terena place.

### atmosphere-parliament-day.jpg

- **Use:** Assembly institutional banner.
- **Commons file:** [Wien - Parlamentsgebäude.JPG](https://commons.wikimedia.org/wiki/File:Wien_-_Parlamentsgeb%C3%A4ude.JPG)
- **Author:** C.Stadler/Bwag
- **License:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- **Note:** Daytime legislature exterior for chamber atmosphere only.

### atmosphere-legislature.jpg

- **Use:** Executive institutional banner.
- **Commons file:** [Palace of Westminster, London - Feb 2007.jpg](https://commons.wikimedia.org/wiki/File:Palace_of_Westminster,_London_-_Feb_2007.jpg)
- **Author:** Diliff
- **License:** [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5)
- **Note:** Legislative architecture atmosphere; not a Terena building.

### atmosphere-parliament-night.jpg

- **Use:** Login / register visual panel; elections institutional banner.
- **Commons file:** [Parlamento de Budapest de noche.JPG](https://commons.wikimedia.org/wiki/File:Parlamento_de_Budapest_de_noche.JPG)
- **Author:** Gabrielinfante92
- **License:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- **Note:** Night civic landmark for auth/election mood only.

---

## Vectors & maps

| Asset | Source | License notes |
|-------|--------|---------------|
| `terena-seal.svg` | Hand-authored SVG (Concept E navy / steel / gold) | Original institutional mark for the site |
| Province / constituency map paths | Derived from `packages/content/terena/*.geojson` | Canonical Terena cartography |

---

## Future developer imagery checklist

1. Prefer Wikimedia Commons / Unsplash / other clearly licensed photography; record author, license URL, Commons/source URL, and local filename here **before** merge.
2. Never use AI image generators for photographs, portraits, flags, illustrations, or institutional artwork.
3. Do not invent captions that place real-world photos inside Terena.
4. Prefer SVG for seals, icons, and diagrams.
5. Empty full-bleed gradients are not a substitute for removed imagery — choose an authentic alternative or omit the visual plane.
