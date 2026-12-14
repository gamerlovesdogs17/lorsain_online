/**
 * Generate portrait atlas contact sheet HTML + copy 200w thumbs into evidence.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("docs/phase10/portrait-atlas");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const outDir = path.resolve("docs/phase10/visual-evidence/portrait-contact-sheet");
fs.mkdirSync(outDir, { recursive: true });

const cards = [];
for (const e of manifest.entries) {
  const src = path.join(root, e.assetDir, "200w.webp");
  const destName = `${e.canonSeedId}.webp`;
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outDir, destName));
  }
  cards.push(`
    <figure class="card">
      <img src="${destName}" alt="${e.name}" width="120" height="120" />
      <figcaption>
        <strong>${e.name}</strong><br/>
        <code>${e.canonSeedId}</code><br/>
        ${Array.isArray(e.roles) ? e.roles.join(", ") : ""}<br/>
        <span class="meta">${e.license} · ${e.approvalStatus}</span>
      </figcaption>
    </figure>`);
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Lorsain Phase 10 Portrait Atlas Contact Sheet</title>
<style>
  body { font-family: Georgia, serif; background: #0f1419; color: #e8eef4; margin: 0; padding: 2rem; }
  h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
  .sub { color: #9aa7b5; margin-bottom: 1.5rem; max-width: 52rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 1rem; }
  .card { margin: 0; background: #1a222c; border: 1px solid #2a3542; border-radius: 8px; padding: .75rem; }
  img { width: 100%; height: auto; border-radius: 6px; background: #111; display: block; }
  figcaption { font-size: .78rem; line-height: 1.35; margin-top: .5rem; }
  code { font-size: .72rem; color: #9ec5ff; }
  .meta { color: #8b98a6; }
</style>
</head>
<body>
  <h1>Phase 10 NPC Portrait Atlas</h1>
  <p class="sub">${manifest.count} distinct illustrated identities · style ${manifest.style} ·
  license ${manifest.styleLicense} · ${manifest.note}</p>
  <div class="grid">${cards.join("\n")}</div>
</body>
</html>`;

fs.writeFileSync(path.join(outDir, "index.html"), html);
fs.writeFileSync(
  path.join(outDir, "MANIFEST.md"),
  [
    `# Portrait contact sheet`,
    ``,
    `- Generated: ${new Date().toISOString()}`,
    `- Count: ${manifest.count}`,
    `- Style: ${manifest.style}`,
    `- License: ${manifest.styleLicense}`,
    `- Approval: approved-system-atlas (DiceBear Lorelei CC0; not AI photographs)`,
    ``,
    `| Canon ID | Name | Roles |`,
    `| --- | --- | --- |`,
    ...manifest.entries.map(
      (e) => `| ${e.canonSeedId} | ${e.name} | ${(e.roles || []).join(", ")} |`,
    ),
    ``,
  ].join("\n"),
);
console.log("contact sheet", outDir, "cards", manifest.count);
