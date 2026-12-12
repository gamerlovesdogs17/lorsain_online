import fs from "node:fs";
import path from "node:path";

const p = path.resolve("packages/content/src/geography.test.ts");
let c = fs.readFileSync(p, "utf8");
if (!c.includes("CONSTITUENCY_MAP_PATHS")) {
  c = c.replace(
    'import { PROVINCE_MAP_PATHS } from "./map-paths";',
    'import { PROVINCE_MAP_PATHS, CONSTITUENCY_MAP_PATHS } from "./map-paths";',
  );
  c += `
describe("constituency map paths", () => {
  it("covers all 48 STV constituencies", () => {
    expect(CONSTITUENCY_MAP_PATHS).toHaveLength(48);
    expect(CONSTITUENCY_MAP_PATHS.every((p) => p.d.length > 10)).toBe(true);
    expect(CONSTITUENCY_MAP_PATHS.reduce((s, p) => s + p.seats, 0)).toBe(420);
  });
});
`;
  fs.writeFileSync(p, c);
  console.log("geography tests updated");
} else {
  console.log("already updated");
}
