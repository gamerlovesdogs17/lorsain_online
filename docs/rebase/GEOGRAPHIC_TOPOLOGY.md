# Geographic topology reference

This is the permanent reference for Terena's generated district geography. The canonical inputs are the 21 province polygons in `src/lib/countries/ter/data/terena_provinces.geojson` and the 48 district identities, populations, seats and province population shares in `src/lib/countries/ter/data/terena_geography.json`. The generator is `scripts/rebase/build-terena-maps.mjs`; it writes the district GeoJSON and the compact public map assets `public/maps/ter-provinces.json` and `public/maps/ter-constituencies.json`. `TER_MAP_ASSET_VERSION` in `src/lib/countries/ter/geographyFacts.ts` is bumped when the geometry changes so cached map assets refresh.

## Topology invariants

- **Contiguous mainland territory:** each of the 48 districts has at most one connected land piece on each inhabited landmass. A district may have separate polygons for offshore islands or for pieces in different provinces, but it must not contain two disconnected mainland fragments.
- **Cross-region districts join at real borders:** a district listed for multiple provinces must touch each listed province and its pieces must share a real boundary across the provincial border, merging into one connected shape. It is not enough to draw a detached piece in each province.
- **Full partition:** the union of the 48 districts equals the union of the 21 provinces within 0.2% area, and summed district area differs from the union by less than 1% (no material overlaps or gaps).
- **Population and seat identity:** each district preserves its canonical id, district number, population, seats, country id, plurality province, province population shares, cross-region flag and SVG path id. Totals remain 48 districts, 21 provinces, 420 seats and 72,000,000 residents.
- **Proportional province pieces:** each district piece inside a province is approximately proportional to the district's share of that province's population (test tolerance below 35% relative error, with exact coverage of each province).
- **Organic shapes:** districts are not rectangular grid cells. The generator produces smoothed polygons with at least 16 vertices and a fill ratio of the bounding box below 0.85, averaging below 0.65 across districts.

## How the generator works

1. **Shared lattice.** Every province is cut on one global lattice (`TERRITORY_GRID_STEP = 0.07`) so cells on both sides of a provincial border share cut lines. Each lattice square is clipped to the inhabited province land; a clipped square with multiple connected pieces is split into separate cells so a district never inherits a detached sliver with a cell it owns.
2. **Community seeds and gateways.** Each district first gets a seed cell near its community anchors. Cross-region districts also get paired border gateway cells. Gateways are ordered along shared borders and routed through the province grid so gateways on both sides stay non-crossing and every district can join its gateways inside each province.
3. **Connected growth.** Cells are assigned to district regions by growing connected clusters from seeds and gateways, with population-weighted targets and adjacency constraints. This makes districts contiguous by construction rather than repairing disconnected pieces after a Voronoi split.
4. **Corridor routing and border ordering.** Corridors between gateways and seeds use grid paths, and border segments are ordered so district connections do not cross. Smoothing keeps narrow corridors open and avoids pinched shapes.
5. **Assembly and validation.** Pieces are merged per district across province lines, tiny detached slivers are removed while inhabited coastal islands are kept, and the generator throws before writing if coverage drifted or any district has disconnected mainland fragments. `--check` verifies the checked-in GeoJSON and public assets are synchronized with the generator; `--verbose` prints coverage numbers.

## Data consumers

- `src/lib/countries/ter/geographyFacts.ts` reads district facts and exposes the map asset version.
- `public/maps/ter-constituencies.json` and `public/maps/ter-provinces.json` are the compact geometry assets loaded by the Atlas and the Assembly roster map.
- `src/lib/countries/ter/districtEconomy.ts` uses district province population shares to allocate regional reference output and blend regional indices; because the same shares drive geography and estimates, a district crossing province lines blends exactly the regions its territory covers.
- The Assembly roster map uses province and district geometry for representation, vacancy and focus.

## Regeneration and checks

```bash
node scripts/rebase/build-terena-maps.mjs
node scripts/rebase/build-terena-maps.mjs --check
npx vitest run src/lib/countries/ter/constituencyGeography.test.ts
```

`src/lib/countries/ter/constituencyGeography.test.ts` enforces the invariants above, including the shared-border join check for cross-region districts and the `--check` synchronization test. Changes to province polygons, district shares or generator logic must regenerate both the GeoJSON and public assets and pass this test.
