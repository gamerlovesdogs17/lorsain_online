/**
 * Lorelei (archived) vs Notionists (current) before/after contact sheet.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("docs/phase10");
const lorelei = path.join(root, "portrait-atlas-lorelei-backup");
const notion = path.join(root, "portrait-atlas");
const outDir = path.join(root, "visual-evidence", "portrait-before-after");
fs.mkdirSync(outDir, { recursive: true });

const manN = JSON.parse(fs.readFileSync(path.join(notion, "manifest.json"), "utf8"));
const manL = fs.existsSync(path.join(lorelei, "manifest.json"))
  ? JSON.parse(fs.readFileSync(path.join(lorelei, "manifest.json"), "utf8"))
  : { entries: [] };

const pick = (manN.entries || []).slice(0, 12);
const rows = pick
  .map((e) => {
    const id = e.canonSeedId;
    const lSrc = path.join(lorelei, "assets", id, "200w.webp");
    const nSrc = path.join(notion, "assets", id, "200w.webp");
    const lOk = fs.existsSync(lSrc);
    const nOk = fs.existsSync(nSrc);
    if (lOk) fs.copyFileSync(lSrc, path.join(outDir, `${id}-lorelei.webp`));
    if (nOk) fs.copyFileSync(nSrc, path.join(outDir, `${id}-notionists.webp`));
    return { id, name: e.name, roles: (e.roles || []).join(", "), lOk, nOk };
  })
  .filter((r) => r.nOk);

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><title>Portrait before/after</title>
<style>
body{font-family:Georgia,serif;background:#f4f6f8;color:#122;margin:24px;max-width:1100px}
h1{font-size:1.6rem} .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.card{background:#fff;padding:12px;border:1px solid #ccd} img{width:120px;height:120px;border-radius:6px;object-fit:cover}
.pair{display:flex;gap:12px;align-items:center} .meta{font-size:.85rem;color:#456}
</style></head><body>
<h1>Lorelei → Notionists (priority NPCs)</h1>
<p class="meta">Revision comparison sheet. Lorelei archived; Notionists is the development atlas. License: both DiceBear styles CC0.</p>
<div class="grid">
${rows
  .map(
    (r) => `<div class="card"><strong>${r.name}</strong><div class="meta">${r.id} · ${r.roles}</div>
<div class="pair">
  ${r.lOk ? `<div><img src="${r.id}-lorelei.webp" alt=""/><div class="meta">Lorelei</div></div>` : "<div class='meta'>no lorelei</div>"}
  <div><img src="${r.id}-notionists.webp" alt=""/><div class="meta">Notionists</div></div>
</div></div>`,
  )
  .join("\n")}
</div>
</body></html>`;
fs.writeFileSync(path.join(outDir, "index.html"), html);
fs.writeFileSync(
  path.join(outDir, "MANIFEST.md"),
  `# Portrait before/after\n\nLorelei backup entries: ${manL.entries?.length ?? 0}\nNotionists entries: ${manN.count}\nCompared: ${rows.length}\n`,
);
console.log(JSON.stringify({ ok: true, compared: rows.length, outDir }, null, 2));
