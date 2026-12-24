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
