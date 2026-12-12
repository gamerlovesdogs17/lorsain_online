import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const pages = [
  ["A", "prototypes/concept-a-editorial/index.html"],
  ["B", "prototypes/concept-b-institutional/index.html"],
  ["C", "prototypes/concept-c-character/index.html"],
  ["D-home", "prototypes/concept-d/index.html"],
  ["D-assembly", "prototypes/concept-d/assembly.html"],
  ["D-elections", "prototypes/concept-d/elections.html"],
  ["D-messages", "prototypes/concept-d/messages.html"],
  ["D-create", "prototypes/concept-d/create.html"],
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

for (const [label, rel] of pages) {
  const url = pathToFileURL(path.join(root, rel)).href;
  await page.goto(url, { waitUntil: "networkidle" });
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const scrollW = Math.max(doc.scrollWidth, body.scrollWidth);
    const clientW = doc.clientWidth;
    const offenders = [];
    for (const el of document.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.right > clientW + 1 || r.left < -1) {
        const cs = getComputedStyle(el);
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.className || "").toString().slice(0, 80),
          right: Math.round(r.right),
          left: Math.round(r.left),
          width: Math.round(r.width),
          minWidth: cs.minWidth,
          whiteSpace: cs.whiteSpace,
          overflowX: cs.overflowX,
        });
      }
    }
    offenders.sort((a, b) => b.right - a.right);
    return { scrollW, clientW, overflow: scrollW > clientW + 1, top: offenders.slice(0, 12) };
  });
  console.log(`\n=== Concept ${label} ===`);
  console.log(JSON.stringify(metrics, null, 2));
}

await browser.close();
