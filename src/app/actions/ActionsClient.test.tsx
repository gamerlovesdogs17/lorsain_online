// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import ActionsClient from "./ActionsClient";

vi.mock("@/contexts/CurrencyContext", () => ({ useCurrency: () => ({ baseRates: {} }) }));
vi.mock("@/hooks/useGameEvents", () => ({ useGameTurnStatus: () => null }));
vi.mock("./useActionsController", async () => {
  const { CARDS } = await import("./actionsConstants");
  return {
    useActionsController: () => ({
      ready: false,
      character: null,
      actionCosts: null,
      cards: CARDS,
    }),
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("keeps campaign photographs out of the first document", () => {
  const html = renderToStaticMarkup(<ActionsClient />);
  expect(html).toContain('data-coach="action-campaign"');
  expect(html).not.toContain(".webp");
  expect(html).not.toContain("cdn.ahousedividedgame.com");
});

it("loads compact cards when the browser has a saved preference", async () => {
  localStorage.setItem("actionsViewMode", "compact");
  const { container } = render(<ActionsClient />);
  expect(await screen.findByRole("button", { name: "Campaign" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Compact" }).getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector("img")).toBeNull();
});

it("shows browsable, disabled operation cards while live costs are loading", () => {
  render(<ActionsClient />);

  expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(11);
  const research = screen.getByRole("tab", { name: /Intelligence/ });
  fireEvent.click(research);
  expect(research.getAttribute("aria-selected")).toBe("true");
  expect(screen.queryByRole("heading", { name: "Campaign", level: 3 })).toBeNull();
  const grid = screen.getByRole("region", { name: /Intelligence/ });
  const buttons = within(grid).getAllByRole("button");
  expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(true);
  expect(within(grid).queryByRole("link")).toBeNull();
});
