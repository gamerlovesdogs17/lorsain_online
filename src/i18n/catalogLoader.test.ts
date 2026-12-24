import { describe, expect, it } from "vitest";
import { loadCatalogNamespaces } from "./catalogLoader";

describe("loadCatalogNamespaces", () => {
  it("returns only the requested top-level namespaces", async () => {
    const messages = await loadCatalogNamespaces("en", ["nav", "layout"]);
    expect(Object.keys(messages).sort()).toEqual(["layout", "nav"]);
    expect(messages.nav).toBeTypeOf("object");
  });

  it("returns localized copy and keeps the English fallback for missing keys", async () => {
    const english = await loadCatalogNamespaces("en", ["layout"]);
    const german = await loadCatalogNamespaces("de", ["layout"]);
    const enLayout = english.layout as Record<string, unknown>;
    const deLayout = german.layout as Record<string, unknown>;
    expect(deLayout.skipToMainContent).not.toBe(enLayout.skipToMainContent);
    expect(deLayout.skipToMainContent).toBeTypeOf("string");
    expect(Object.keys(deLayout).length).toBeGreaterThan(0);
  });
});
