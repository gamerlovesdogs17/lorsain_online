/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  TerenaAssemblyConstituency,
  TerenaAssemblyProvince,
} from "@/lib/countries/ter/assemblyRead";
import { AssemblyRosterMap, type PoliticalFill } from "./AssemblyRosterMap";

const fixtures = vi.hoisted(() => ({
  provinces: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "P01",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-12, 0],
              [-12, 4],
              [-6, 4],
              [-6, 0],
              [-12, 0],
            ],
          ],
        },
      },
      {
        type: "Feature",
        id: "FDV",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-2, 4],
              [-2, 5.5],
              [-0.5, 5.5],
              [-0.5, 4],
              [-2, 4],
            ],
          ],
        },
      },
    ],
  },
  constituencies: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "C001",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-12, 0],
              [-12, 4],
              [-9, 4],
              [-9, 0],
              [-12, 0],
            ],
          ],
        },
      },
      {
        type: "Feature",
        id: "C002",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-9, 0],
              [-9, 4],
              [-6, 4],
              [-6, 0],
              [-9, 0],
            ],
          ],
        },
      },
      {
        type: "Feature",
        id: "C003",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-2, 4],
              [-2, 5.5],
              [-0.5, 5.5],
              [-0.5, 4],
              [-2, 4],
            ],
          ],
        },
      },
    ],
  },
}));

vi.mock("@/lib/maps/mapLoad", () => ({
  fetchMapJson: vi.fn(async (url: string) =>
    url.includes("provinces") ? fixtures.provinces : fixtures.constituencies
  ),
}));

afterEach(cleanup);

const provinces: TerenaAssemblyProvince[] = [
  { id: "P01", name: "Solenne", population: 1_000_000 },
  { id: "FDV", name: "Federal District of Valen", population: 500_000 },
];
const constituencies: TerenaAssemblyConstituency[] = [
  {
    id: "C001",
    name: "Alpha",
    population: 500_000,
    seats: 2,
    provinceIds: ["P01"],
    crossesProvinceBoundaries: false,
  },
  {
    id: "C002",
    name: "Border",
    population: 500_000,
    seats: 2,
    provinceIds: ["P01", "FDV"],
    crossesProvinceBoundaries: true,
  },
  {
    id: "C003",
    name: "Valen Central",
    population: 500_000,
    seats: 1,
    provinceIds: ["FDV"],
    crossesProvinceBoundaries: false,
  },
];
const politicalFill: PoliticalFill = {
  state: "party",
  color: "#336699",
  label: "Labour Party",
  detail: "2 of 2 seats",
};

function renderMap(overrides: Partial<React.ComponentProps<typeof AssemblyRosterMap>> = {}) {
  const props: React.ComponentProps<typeof AssemblyRosterMap> = {
    provinces,
    constituencies,
    selectedProvinceId: null,
    selectedConstituencyId: null,
    memberSeatsByConstituency: new Map([["C001", 2]]),
    provincePolitical: new Map([
      ["P01", politicalFill],
      ["FDV", politicalFill],
    ]),
    districtPolitical: new Map([
      ["C001", politicalFill],
      ["C002", politicalFill],
      ["C003", politicalFill],
    ]),
    onSelectProvince: vi.fn(),
    onSelectConstituency: vi.fn(),
    onBackToRegion: vi.fn(),
    onBackToNation: vi.fn(),
    ...overrides,
  };
  const view = render(<AssemblyRosterMap {...props} />);
  return {
    props,
    ...view,
    rerenderMap: (next: Partial<React.ComponentProps<typeof AssemblyRosterMap>>) =>
      view.rerender(<AssemblyRosterMap {...props} {...next} />),
  };
}

function transform(container: HTMLElement): string {
  return container.querySelector("svg > g")?.getAttribute("transform") ?? "";
}

function scaleOf(container: HTMLElement): number {
  const match = transform(container).match(/scale\(([^)]+)\)/);
  return match ? Number(match[1]) : NaN;
}

describe("AssemblyRosterMap selection and viewport", () => {
  it("focuses the selected province and then the selected constituency, and resets to the nation", async () => {
    const { container, rerenderMap } = renderMap();
    await screen.findByRole("button", { name: /Region: Solenne/ });
    expect(transform(container)).toBe("translate(0 0) scale(1)");

    rerenderMap({ selectedProvinceId: "P01" });
    await waitFor(() => expect(scaleOf(container)).toBeGreaterThan(1));
    expect(transform(container)).not.toBe("translate(0 0) scale(1)");
    expect(screen.getByRole("button", { name: /Region: Solenne/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /District: Alpha/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /District: Border/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /District: Valen Central/ })).toBeNull();
    const provinceTransform = transform(container);

    rerenderMap({ selectedProvinceId: "P01", selectedConstituencyId: "C001" });
    await waitFor(() => expect(transform(container)).not.toBe(provinceTransform));
    expect(scaleOf(container)).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "Back to region" })).toBeTruthy();

    rerenderMap({ selectedProvinceId: null, selectedConstituencyId: null });
    await waitFor(() => expect(transform(container)).toBe("translate(0 0) scale(1)"));
  });

  it("focuses tiny regions such as the Federal District and shows cross-province districts in each region", async () => {
    const { container, rerenderMap } = renderMap({ selectedProvinceId: "FDV" });
    await screen.findByRole("button", { name: /District: Valen Central/ });
    expect(screen.getByRole("button", { name: /District: Border/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /District: Alpha/ })).toBeNull();
    await waitFor(() => expect(scaleOf(container)).toBeGreaterThan(1));

    rerenderMap({ selectedProvinceId: "FDV", selectedConstituencyId: "C003" });
    await waitFor(() => expect(scaleOf(container)).toBeGreaterThan(1));
    const focused = scaleOf(container);
    expect(Number.isFinite(focused)).toBe(true);
    expect(focused).toBeLessThanOrEqual(7);
  });

  it("selects provinces and constituencies by click and keyboard and exposes the back controls", async () => {
    const onSelectProvince = vi.fn();
    const onSelectConstituency = vi.fn();
    const onBackToRegion = vi.fn();
    const onBackToNation = vi.fn();
    const { container, rerenderMap } = renderMap({
      onSelectProvince,
      onSelectConstituency,
      onBackToRegion,
      onBackToNation,
    });
    const province = await screen.findByRole("button", { name: /Region: Solenne/ });
    fireEvent.click(province);
    expect(onSelectProvince).toHaveBeenCalledWith("P01");
    fireEvent.keyDown(province, { key: "Enter" });
    expect(onSelectProvince).toHaveBeenCalledTimes(2);

    rerenderMap({
      selectedProvinceId: "P01",
      onSelectProvince,
      onSelectConstituency,
      onBackToRegion,
      onBackToNation,
    });
    const district = await screen.findByRole("button", { name: /District: Alpha/ });
    fireEvent.click(district);
    expect(onSelectConstituency).toHaveBeenCalledWith("C001");
    fireEvent.keyDown(district, { key: " " });
    expect(onSelectConstituency).toHaveBeenCalledTimes(2);

    rerenderMap({
      selectedProvinceId: "P01",
      selectedConstituencyId: "C001",
      onSelectProvince,
      onSelectConstituency,
      onBackToRegion,
      onBackToNation,
    });
    fireEvent.click(screen.getByRole("button", { name: "Back to region" }));
    expect(onBackToRegion).toHaveBeenCalledTimes(1);
    rerenderMap({
      selectedProvinceId: "P01",
      onSelectProvince,
      onSelectConstituency,
      onBackToRegion,
      onBackToNation,
    });
    fireEvent.click(screen.getByRole("button", { name: "National view" }));
    expect(onBackToNation).toHaveBeenCalledTimes(1);

    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    const before = transform(container);
    fireEvent.click(zoomIn);
    await waitFor(() => expect(transform(container)).not.toBe(before));
  });
});
