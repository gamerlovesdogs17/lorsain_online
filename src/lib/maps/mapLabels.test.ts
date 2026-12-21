import { describe, expect, it } from "vitest";
import { layoutMapLabels } from "./mapLabels";

const IDENTITY = { scale: 1, x: 0, y: 0 };

describe("layoutMapLabels", () => {
  it("prevents overlapping labels by favouring larger areas", () => {
    const placements = layoutMapLabels(
      [
        { id: "small", x: 100, y: 100, area: 100, text: "Small District" },
        { id: "large", x: 104, y: 100, area: 900, text: "Large District" },
      ],
      { viewport: IDENTITY, padding: 2 }
    );
    expect(placements.find((row) => row.id === "large")?.show).toBe(true);
    expect(placements.find((row) => row.id === "small")?.show).toBe(false);
  });

  it("reveals labels again when zoomed in", () => {
    const candidates = [
      { id: "a", x: 100, y: 100, area: 100, text: "Long District Name" },
      { id: "b", x: 130, y: 100, area: 200, text: "Other District" },
    ];
    expect(
      layoutMapLabels(candidates, { viewport: IDENTITY }).filter((row) => row.show)
    ).toHaveLength(1);
    const zoomed = layoutMapLabels(candidates, {
      viewport: { scale: 4, x: -300, y: -300 },
    });
    expect(zoomed.filter((row) => row.show)).toHaveLength(2);
  });

  it("uses the area threshold at current zoom and always reveals priority labels", () => {
    const tiny = { id: "tiny", x: 50, y: 50, area: 40, text: "Tiny" };
    expect(layoutMapLabels([tiny], { viewport: IDENTITY, minArea: 100 })[0].show).toBe(false);
    expect(
      layoutMapLabels([{ ...tiny, priority: true }], { viewport: IDENTITY, minArea: 100 })[0].show
    ).toBe(true);
    expect(
      layoutMapLabels([tiny], { viewport: { scale: 2, x: 0, y: 0 }, minArea: 100 })[0].show
    ).toBe(true);
  });

  it("keeps colliding priority labels non-overlapping and prefers selection over hover", () => {
    const placements = layoutMapLabels(
      [
        {
          id: "hover",
          x: 103,
          y: 100,
          area: 100,
          text: "Hovered District",
          priority: true,
          priorityRank: 2,
        },
        {
          id: "selected",
          x: 100,
          y: 100,
          area: 100,
          text: "Selected District",
          priority: true,
          priorityRank: 0,
        },
        {
          id: "other-hover",
          x: 300,
          y: 100,
          area: 100,
          text: "Other District",
          priority: true,
          priorityRank: 2,
        },
      ],
      { viewport: IDENTITY, padding: 2, minArea: 10_000 }
    );
    expect(placements.find((row) => row.id === "selected")?.show).toBe(true);
    expect(placements.find((row) => row.id === "hover")?.show).toBe(false);
    expect(placements.find((row) => row.id === "other-hover")?.show).toBe(true);
    const colliding = layoutMapLabels(
      [
        { id: "first", x: 100, y: 100, area: 100, text: "First", priority: true },
        { id: "second", x: 102, y: 100, area: 100, text: "Second", priority: true },
      ],
      { viewport: IDENTITY, padding: 2 }
    );
    expect(colliding.filter((row) => row.show)).toHaveLength(1);
  });

  it("uses a smaller font for small-label ids", () => {
    const placements = layoutMapLabels(
      [
        { id: "a", x: 40, y: 40, area: 200, text: "Alpha" },
        { id: "b", x: 400, y: 400, area: 200, text: "Beta", small: true },
      ],
      { viewport: IDENTITY }
    );
    expect(placements.find((row) => row.id === "b")!.fontSize).toBeLessThan(
      placements.find((row) => row.id === "a")!.fontSize
    );
  });
});
