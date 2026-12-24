// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SituationRoomActions } from "./SituationRoomActions";

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  useSearchParams: () => ({ get: () => null }),
}));
vi.mock("@/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));

const NODE = {
  nodeId: "response",
  type: "choice",
  title: "Flood response",
  description: "Choose how the province answers.",
  requiredRoles: ["stateGovernor"],
  options: [
    {
      optionId: "restore",
      label: "Fund repairs",
      description: "Release emergency funds.",
      effects: [],
    },
  ],
};

function feed() {
  return {
    crises: [
      {
        crisis: {
          _id: "65b0000000000000000000aa",
          name: "Valen Flooding",
          description: "Flooding along the river.",
          scope: "region",
          effects: [],
        },
        interaction: null,
        currentNode: NODE,
        canInteract: true,
        timeRemainingMinutes: 90,
        hasContributed: false,
        optionAvailability: null,
        v2: null,
      },
    ],
    regionNames: {},
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SituationRoomActions", () => {
  it("submits an open decision through the existing interaction endpoint", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (url.includes("/interact") ? { success: true } : feed()),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(<SituationRoomActions hasCharacter />);

    const option = await screen.findByRole("button", { name: /Fund repairs/ });
    fireEvent.click(option);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/crises/65b0000000000000000000aa/interact",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ optionId: "restore" }),
        })
      );
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Decision submitted", "success");
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("disables an option the character cannot take and shows why", async () => {
    const data = feed();
    data.crises[0].optionAvailability = {
      restore: { eligible: false, reasons: ["The province has no reserve left"] },
    } as never;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => data }))
    );

    render(<SituationRoomActions hasCharacter />);

    const option = await screen.findByRole("button", { name: /Fund repairs/ });
    expect((option as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("The province has no reserve left")).toBeTruthy();
  });

  it("pledges aid with the default share of GDP as a decimal fraction", async () => {
    const data = feed();
    data.crises[0].crisis.name = "Provincial Flood Aid";
    data.crises[0].currentNode = {
      ...NODE,
      type: "aid",
      options: undefined,
      aidMaxPctGdp: 0.02,
      aidDefaultPctGdp: 0.005,
    } as never;
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (url.includes("/interact") ? { success: true } : data),
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(<SituationRoomActions hasCharacter />);

    const pledge = await screen.findByRole("button", { name: "Pledge aid" });
    fireEvent.click(pledge);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/crises/65b0000000000000000000aa/interact",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ pctGdp: 0.005 }),
        })
      );
    });
    expect(mocks.showToast).toHaveBeenCalledWith("Aid pledge submitted", "success");
  });

  it("renders an empty state when no response is open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ crises: [], regionNames: {} }),
      }))
    );
    render(<SituationRoomActions hasCharacter />);
    expect(
      await screen.findByText(/no crisis decisions or levers open to your character right now/i)
    ).toBeTruthy();
  });
});
