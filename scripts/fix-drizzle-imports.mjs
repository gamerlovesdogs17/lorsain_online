import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(p);
  }
  return out;
}

const dbPkgPath = path.join(root, "packages/db/package.json");
const dbPkg = JSON.parse(fs.readFileSync(dbPkgPath, "utf8"));
dbPkg.exports = dbPkg.exports ?? {};
dbPkg.exports["./drizzle"] = "./src/drizzle.ts";
fs.writeFileSync(dbPkgPath, JSON.stringify(dbPkg, null, 2) + "\n");

const webPkgPath = path.join(root, "apps/web/package.json");
const webPkg = JSON.parse(fs.readFileSync(webPkgPath, "utf8"));
delete webPkg.dependencies["drizzle-orm"];
fs.writeFileSync(webPkgPath, JSON.stringify(webPkg, null, 2) + "\n");

for (const file of walk(path.join(root, "apps/web/src"))) {
  let c = fs.readFileSync(file, "utf8");
  const n = c
    .replaceAll('from "drizzle-orm"', 'from "@lorsain/db/drizzle"')
    .replaceAll("from 'drizzle-orm'", "from '@lorsain/db/drizzle'");
  if (n !== c) {
    fs.writeFileSync(file, n);
    console.log("fixed", path.relative(root, file));
  }
}
console.log("done");
