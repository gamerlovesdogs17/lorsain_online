// Builds the static Campaign Manager map for Terena from the authoritative
// province and constituency GeoJSON. Run: node scripts/ops/generateTerenaCampaignGeo.mjs
import fs from "node:fs";
import { geoMercator, geoPath } from "d3-geo";

const W = 660;
const H = 626;
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const provinces = read("public/maps/ter-provinces.json");
const constituencies = read("public/maps/ter-constituencies.json");
const geography = read("src/lib/countries/ter/data/terena_geography.json");
const names = Object.fromEntries(geography.provinces.map((p) => [p.id, p.name]));
const districtNames = JSON.parse(
  fs.readFileSync("src/lib/countries/ter/data/terena_constituencies.geojson", "utf8")
);
const cNames = Object.fromEntries(
  districtNames.features.map((f) => [f.properties.id, f.properties.name ?? f.properties.id])
);

const projection = geoMercator().fitExtent(
  [
    [20, 20],
    [W - 20, H - 20],
  ],
  provinces
);
const path = geoPath(projection);

const regions = {};
for (const f of provinces.features) {
  const id = f.properties.id;
  const d = path(f);
  const bb = path.bounds(f).flat();
  regions[id] = { n: names[id] ?? id, d, bb, nb: [] };
}
for (const [id, r] of Object.entries(regions)) {
  r.nb = Object.keys(regions).filter((other) => {
    if (other === id) return false;
    const b = regions[other].bb;
    return !(r.bb[2] + 3 < b[0] || b[2] + 3 < r.bb[0] || r.bb[3] + 3 < b[1] || b[3] + 3 < r.bb[1]);
  });
}

const assemblyUnits = {};
const unitToRegions = {};
for (const f of constituencies.features) {
  const id = f.properties.id;
  const d = path(f);
  const shares = f.properties.province_population_shares ?? [];
  const pids = shares.map((s) => s.province_id).filter((p) => regions[p]);
  unitToRegions[id] = pids;
  for (const pid of pids) {
    (assemblyUnits[pid] ??= []).push({ id, n: cNames[id] ?? id, d });
  }
}

const out = {
  w: W,
  h: H,
  regions,
  units: null,
  unitOffsetY: 0,
  unitLayers: {
    assembly: { units: assemblyUnits, unitLabelPlural: "Constituencies" },
  },
  unitLayerByType: {
    terAssembly: "assembly",
    special_terAssembly: "assembly",
  },
  unitToRegions,
  labelMin: [26, 18],
  notice:
    "Terena presidential contests use one national ranked ballot, so no provincial vote totals are recorded. Provincial maps show the official boundaries only.",
};
fs.writeFileSync("public/geo/campaign-manager/ter.json", JSON.stringify(out));
console.log(
  `wrote ter.json: ${Object.keys(regions).length} provinces, ${Object.keys(unitToRegions).length} constituencies`
);
