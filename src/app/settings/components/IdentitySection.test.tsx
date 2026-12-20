// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import en from "../../../../messages/en/settings.json";
import de from "../../../../messages/de/settings.json";
import { IdentitySection } from "./IdentitySection";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
afterEach(() => {
  cleanup();
});

describe("Lorsain identity settings", () => {
  it("shows local account guidance without external provider links", () => {
    render(<IdentitySection character={{}} onCharacterUpdate={vi.fn()} />);
    expect(screen.getByText("identity.localTitle")).toBeTruthy();
    expect(screen.getByText("identity.localBody")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.querySelector('a[href^="/api/auth/discord"]')).toBeNull();
    expect(document.querySelector('a[href^="/api/auth/google"]')).toBeNull();
    expect(document.querySelector('a[href^="/api/auth/apple"]')).toBeNull();
  });

  it("has local identity messages in both supported translations", () => {
    for (const messages of [en, de]) {
      expect(messages.settings.identity.localTitle).toBeTruthy();
      expect(messages.settings.identity.localBody).toBeTruthy();
      expect(messages.settings.identity.localSecurity).toBeTruthy();
    }
  });
});
