import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const archive = "c2a1c92a099516d7933bd413d6fdce4df70e3e98";
const assets = [
  ["brand/lorsain-mark.svg", "public/brand/lorsain-mark.svg"],
  ["brand/lorsain-mark-192.png", "public/brand/lorsain-mark-192.png"],
  ["brand/lorsain-mark-512.png", "public/brand/lorsain-mark-512.png"],
  ["brand/lorsain-mark-32.png", "src/app/icon.png"],
  ["brand/lorsain-mark-180.png", "src/app/apple-icon.png"],
  ["imagery/terena-seal.svg", "public/brand/terena-seal.svg"],
];
const check = process.argv.includes("--check");
for (const [name, destination] of assets) {
  const original = execFileSync("git", ["show", `${archive}:apps/web/public/${name}`], {
    cwd: root,
  });
  const target = path.join(root, destination);
  if (check) {
    if (!fs.existsSync(target) || !fs.readFileSync(target).equals(original)) {
      throw new Error(`Brand asset differs from the approved archive: ${destination}`);
    }
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, original);
  }
  console.log(`${check ? "Verified" : "Recovered"} ${destination}`);
}
