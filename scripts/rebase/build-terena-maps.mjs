import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const check = process.argv.includes("--check");
for (const layer of ["provinces", "constituencies"]) {
  const source = path.join(root, `src/lib/countries/ter/data/terena_${layer}.geojson`);
  const destination = path.join(root, `public/maps/ter-${layer}.json`);
  const collection = JSON.parse(fs.readFileSync(source, "utf8"));
  const output =
    JSON.stringify({
      type: collection.type,
      features: collection.features.map(({ id, geometry, properties }) => ({
        type: "Feature",
        id,
        properties: { id: properties.id },
        geometry,
      })),
    }) + "\n";
  if (check) {
    if (!fs.existsSync(destination) || fs.readFileSync(destination, "utf8") !== output) {
      throw new Error(`Regenerate Terena map asset: ${layer}`);
    }
  } else {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, output);
  }
  console.log(`${check ? "Verified" : "Generated"} ${collection.features.length} ${layer}`);
}
