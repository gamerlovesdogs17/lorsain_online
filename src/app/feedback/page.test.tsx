// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error("NEXT_REDIRECT:" + url);
});

vi.mock("next/navigation", () => ({ redirect }));

import LegacyFeedbackPage from "./page";

describe("legacy feedback route", () => {
  it("redirects to the Lorsain contact page", () => {
    expect(() => LegacyFeedbackPage()).toThrow("NEXT_REDIRECT:/contact");
    expect(redirect).toHaveBeenCalledWith("/contact");
  });
});
