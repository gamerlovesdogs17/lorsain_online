import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  LEGACY_COUNTRY_ROOTS,
  countryScopedUrl,
  legacyCountryRootRedirects,
} from "./countryRedirect";

describe("countryScopedUrl", () => {
  it("defaults to the United States when no country is given", () => {
    expect(countryScopedUrl("politicians")).toBe("/country/ter/politicians");
    expect(countryScopedUrl("politicians", {})).toBe("/country/ter/politicians");
    expect(countryScopedUrl("politicians", { country: "" })).toBe("/country/ter/politicians");
  });

  it("lower-cases the requested country and keeps the destination path", () => {
    expect(countryScopedUrl("politicians", { country: "UK" })).toBe("/country/uk/politicians");
    expect(countryScopedUrl("parties/coalition/abc", { country: "IE" })).toBe(
      "/country/ie/parties/coalition/abc"
    );
  });

  it("uses the first value when the query parameter is repeated", () => {
    expect(countryScopedUrl("budget", { country: ["JP", "US"] })).toBe("/country/jp/budget");
  });
});

describe("legacyCountryRootRedirects", () => {
  it("covers every legacy root page that redirects in the browser", () => {
    const pageFor = (path: string) =>
      join(process.cwd(), "src/app", path.replace(/:id/g, "[id]"), "page.tsx");
    for (const path of LEGACY_COUNTRY_ROOTS) expect(existsSync(pageFor(path))).toBe(true);
  });

  it("checks the country query before falling back to Terena", () => {
    const rules = legacyCountryRootRedirects().filter((rule) => rule.source === "/politicians");
    expect(rules).toEqual([
      expect.objectContaining({
        has: [expect.objectContaining({ type: "query", key: "country" })],
        destination: "/country/:country/politicians",
      }),
      expect.objectContaining({ destination: "/country/ter/politicians" }),
    ]);
    expect(rules[1]).not.toHaveProperty("has");
    expect(rules.every((rule) => rule.permanent)).toBe(true);
  });
});

describe("guessableUrlRedirects", () => {
  it("sends inherited addresses to active Lorsain screens", async () => {
    const { guessableUrlRedirects } = await import("./countryRedirect");
    const bySource = Object.fromEntries(guessableUrlRedirects().map((r) => [r.source, r]));
    expect(bySource["/help"].destination).toBe("/about");
    expect(bySource["/leaderboard"].destination).toBe("/dashboard");
    expect(bySource["/achievements"].destination).toBe("/profile");
    expect(bySource["/war"].destination).toBe("/dashboard");
    expect(bySource["/parties/:id"].destination).toBe("/parties");
    expect(existsSync(join(process.cwd(), "src/app/parties/page.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src/app/profile/page.tsx"))).toBe(true);
  });
});
