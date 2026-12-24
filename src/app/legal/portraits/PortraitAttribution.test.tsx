/**
 * @vitest-environment happy-dom
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { TerenaPhotographicPortraitCatalogue } from "@/lib/countries/ter/portraits/catalogue";
import { PortraitAttributionContent } from "@/components/portraits/PortraitAttributionContent";

const catalogue: TerenaPhotographicPortraitCatalogue = {
  version: "test",
  status: "approved",
  licensingPolicy: "docs/rebase/TERENA_PHOTOGRAPHIC_PORTRAITS.md",
  illustrativeLikenessNotice:
    "These photographs are illustrative likenesses for fictional characters.",
  entries: [
    {
      id: "TER-P-0001",
      sourceId: "test:1",
      path: "/portraits/terena-photo/TER-P-0001.webp",
      sha256: "a".repeat(64),
      bytes: 20000,
      width: 480,
      height: 600,
      gender: "female",
      ageBand: "adult",
      licence: "CC-BY-4.0",
      licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
      creator: "Example Creator",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
      provenance: "licensed-photo",
      subjectRelease: false,
      realPoliticianLikeness: true,
      subjectName: "Alex Example",
      attribution: "Example Creator / CC BY 4.0 / Wikimedia Commons",
      approved: true,
    },
  ],
};

describe("PortraitAttributionContent", () => {
  it("renders the illustrative likeness notice, credits, licence and source links", () => {
    render(<PortraitAttributionContent catalogue={catalogue} />);
    expect(screen.getByText(/illustrative likenesses/i)).toBeTruthy();
    expect(screen.getByText("Alex Example")).toBeTruthy();
    expect(screen.getByText("TER-P-0001")).toBeTruthy();
    expect(screen.getByRole("link", { name: "CC-BY-4.0" }).getAttribute("href")).toBe(
      "https://creativecommons.org/licenses/by/4.0/"
    );
    expect(screen.getByRole("link", { name: "Wikimedia Commons" }).getAttribute("href")).toBe(
      "https://commons.wikimedia.org/wiki/File:Example.jpg"
    );
    expect(
      screen.getByRole("link", { name: /plain-text attribution notice/i }).getAttribute("href")
    ).toBe("/portraits/terena-photo/NOTICE.txt");
  });
});
