import { describe, expect, it } from "vitest";
import { terenaConsolidatedRedirect } from "./consolidatedRoutes";

describe("terenaConsolidatedRedirect", () => {
  it("sends only consolidated Terena pages to their shared destination", () => {
    expect(terenaConsolidatedRedirect("TER", "overview")).toBe("/politics");
    expect(terenaConsolidatedRedirect("ter", "legislature")).toBe("/assembly/legislation");
    expect(terenaConsolidatedRedirect("TER", "parties")).toBe("/parties");
    expect(terenaConsolidatedRedirect("TER", "executive")).toBe("/government");
  });

  it("leaves elections on the real country page so /elections cannot loop", () => {
    // `/elections` redirects to `/country/ter/elections`; the country page must
    // render instead of redirecting back to `/elections`.
    expect(terenaConsolidatedRedirect("TER", "elections" as never)).toBeNull();
  });

  it("does not redirect other countries or missing codes", () => {
    expect(terenaConsolidatedRedirect("US", "overview")).toBeNull();
    expect(terenaConsolidatedRedirect(null, "parties")).toBeNull();
    expect(terenaConsolidatedRedirect(undefined, "executive")).toBeNull();
  });
});
