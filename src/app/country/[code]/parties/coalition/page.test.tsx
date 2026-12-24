/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import CoalitionDirectoryPage from "./page";

vi.mock("../components/CoalitionCard", () => ({
  CoalitionCard: ({ coalition }: { coalition: { name: string } }) => <div>{coalition.name}</div>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const params = Promise.resolve({ code: "ter" });

it("renders the fetched coalition directory", async () => {
  const fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      coalitions: [
        {
          id: "1",
          sequentialId: 1,
          countryId: "TER",
          name: "Civic Alliance",
          abbreviation: "CA",
          color: "#123456",
          chairName: "Mira Voss",
          totalMembers: 12,
          partyCount: 2,
          memberParties: [],
          createdAt: "2028-01-01T00:00:00.000Z",
        },
      ],
    }),
  }));
  vi.stubGlobal("fetch", fetch);
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <CoalitionDirectoryPage params={params} />
      </Suspense>
    );
    await params;
  });
  expect(await screen.findByText("Civic Alliance")).toBeTruthy();
  expect(screen.getByText("Coalition blocs")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith("/api/country/ter/coalitions");
});

it("shows a clear error when the coalition request fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
  );
  render(
    <Suspense fallback={null}>
      <CoalitionDirectoryPage params={params} />
    </Suspense>
  );
  expect(
    await screen.findByText("Coalitions could not be loaded. Reload the page to try again.")
  ).toBeTruthy();
  expect(screen.queryByText("Coalition blocs")).toBeNull();
});

it("shows the empty state when no coalitions exist", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ coalitions: [] }) }))
  );
  render(
    <Suspense fallback={null}>
      <CoalitionDirectoryPage params={params} />
    </Suspense>
  );
  expect(await screen.findByText("No coalitions formed yet")).toBeTruthy();
});
