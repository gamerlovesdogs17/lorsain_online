// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PoliticalOperationsTabs } from "./PoliticalOperationsTabs";

afterEach(cleanup);

describe("PoliticalOperationsTabs", () => {
  it("shows only the working tabs and never a disabled state election tab", () => {
    render(<PoliticalOperationsTabs activeTab="overview" onChange={vi.fn()} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Overview", "Presidential election"]);
    expect(tabs.every((tab) => !(tab as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.queryByText(/state election/i)).toBeNull();
  });
});
