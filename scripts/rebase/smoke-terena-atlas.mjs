import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { compile } from "@tailwindcss/node";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const output = path.join(root, "docs/rebase/evidence/terena-atlas");
const entry = `
  import React from "react";
  import { createRoot } from "react-dom/client";
  import { NextIntlClientProvider } from "next-intl";
  import { ReferenceCountryAtlas } from "./src/components/maps/ReferenceCountryAtlas";
  import { TER_ATLAS } from "./src/lib/countries/ter/atlas";
  import messages from "./messages/en/elections.json";
  createRoot(document.getElementById("root")).render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <ReferenceCountryAtlas atlas={TER_ATLAS} />
    </NextIntlClientProvider>
  );
`;
const bundle = await build({
  stdin: { contents: entry, resolveDir: root, loader: "tsx" },
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "offline-observability",
      setup(builder) {
        builder.onResolve({ filter: /sentryClientLazy$/ }, () => ({
          path: "telemetry",
          namespace: "offline",
        }));
        builder.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
          contents: "export function captureClientException() {}",
          loader: "js",
        }));
      },
    },
  ],
});
const cssFile = path.join(root, "src/app/globals.css");
const stylesheet = await compile(fs.readFileSync(cssFile, "utf8"), {
  base: path.dirname(cssFile),
  from: cssFile,
  onDependency() {},
});
const componentSource = [
  "src/components/maps/ReferenceCountryAtlas.tsx",
  "src/components/RegionMapPaths.tsx",
]
  .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
  .join("\n");
const css = stylesheet.build(componentSource.match(/[\w:[\]#./%()-]+/g) ?? []);
if (process.argv.includes("--prepare")) {
  const assets = Object.fromEntries(
    ["provinces", "constituencies"].map((layer) => [
      `/maps/ter-${layer}.json`,
      JSON.parse(fs.readFileSync(path.join(root, `public/maps/ter-${layer}.json`), "utf8")),
    ])
  );
  const preview = path.join(root, ".cache/rebase/terena-atlas-preview.html");
  fs.mkdirSync(path.dirname(preview), { recursive: true });
  fs.writeFileSync(
    preview,
    `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Terena atlas component preview</title><style>${css}</style></head><body><div id="root"></div><script>const assets=${JSON.stringify(assets)};window.fetch=async(url)=>assets[url]?new Response(JSON.stringify(assets[url]),{status:200,headers:{"Content-Type":"application/json"}}):new Response(null,{status:404});</script><script>${bundle.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></body></html>`
  );
  console.log(`Prepared offline component preview: ${preview}`);
  process.exit(0);
}
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  fs.mkdirSync(output, { recursive: true });
  for (const [name, viewport] of [
    ["desktop", { width: 1440, height: 1000 }],
    ["mobile", { width: 390, height: 844 }],
  ]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.hostname === "atlas.test" &&
        /^\/maps\/ter-(provinces|constituencies)\.json$/.test(url.pathname)
      ) {
        await route.fulfill({
          path: path.join(root, "public", url.pathname),
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      } else await route.abort();
    });
    await page.setContent(
      '<base href="https://atlas.test/"><html data-theme="light"><body><div id="root"></div></body></html>'
    );
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.waitForFunction(
      () => document.querySelectorAll("svg path[role=button]").length === 21
    );
    assert.equal(await page.locator("tbody tr").count(), 21);
    assert.match(await page.locator("tfoot").innerText(), /72,000,000/);
    const provinceSum = await page
      .locator("tbody tr td:first-of-type")
      .evaluateAll((cells) =>
        cells.reduce((sum, cell) => sum + Number(cell.textContent.replaceAll(",", "")), 0)
      );
    assert.equal(provinceSum, 72_000_000);
    await page.getByLabel("Select a location", { exact: true }).selectOption("P09");
    await page.getByRole("heading", { name: "Aurel", exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Federal District of Valen", exact: true })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Federal District of Valen", exact: true }).waitFor();
    await page.screenshot({ path: path.join(output, `${name}-provinces.png`), fullPage: true });
    await page.getByRole("button", { name: "Assembly constituencies", exact: true }).click();
    await page.waitForFunction(
      () => document.querySelectorAll("svg path[role=button]").length === 48
    );
    assert.equal(await page.locator("tbody tr").count(), 48);
    const totals = await page.locator("tbody tr").evaluateAll((rows) =>
      rows.reduce(
        (sum, row) => {
          const cells = row.querySelectorAll("td");
          sum.population += Number(cells[0].textContent.replaceAll(",", ""));
          sum.seats += Number(cells[1].textContent);
          return sum;
        },
        { population: 0, seats: 0 }
      )
    );
    assert.deepEqual(totals, { population: 72_000_000, seats: 420 });
    await page.getByLabel("Select a location", { exact: true }).selectOption("C001");
    assert.match(await page.getByLabel("Location details").innerText(), /Darsen, Northmarch/);
    assert.match(await page.locator("tfoot").innerText(), /420/);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false
    );
    await page.screenshot({
      path: path.join(output, `${name}-constituencies.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      `${name}: map paths, selectors, keyboard selection, displayed totals and overflow passed`
    );
    await page.close();
  }
  fs.writeFileSync(
    path.join(output, "MANIFEST.md"),
    "# Terena atlas component smoke\n\nRendered the production atlas component and shared map renderer in Chromium with the application stylesheet. Local map requests were fulfilled from generated assets; telemetry was stubbed. No running Next server, database, authentication or complete game session was exercised.\n"
  );
} finally {
  await browser.close();
}
