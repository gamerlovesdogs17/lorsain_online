import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/lorsain/LorsainNavbar", () => ({
  LorsainNavbar: () => <i data-c="LorsainNavbar" />,
}));
vi.mock("@/components/lorsain/LorsainFooter", () => ({
  LorsainFooter: () => <i data-c="LorsainFooter" />,
}));
vi.mock("@/components/AuthConnectivityGate", () => ({
  AuthConnectivityGate: () => <i data-c="AuthConnectivityGate" />,
}));
vi.mock("@/components/DeferredShellOverlays", () => ({
  DeferredNominationChoicePrompt: () => <i data-c="NominationChoicePrompt" />,
  DeferredSeasonRecapGate: () => <i data-c="SeasonRecapGate" />,
  DeferredSingleplayerGuide: () => <i data-c="SingleplayerGuide" />,
  DeferredStatAllocationGate: () => <i data-c="StatAllocationGate" />,
  DeferredTurnProgressToast: () => <i data-c="TurnProgressToast" />,
  DeferredWealthTierRepickGate: () => <i data-c="WealthTierRepickGate" />,
}));
vi.mock("@/components/MaintenancePartialBanner", () => ({
  MaintenancePartialBanner: () => <i data-c="MaintenancePartialBanner" />,
}));
vi.mock("@/components/MassCrashAlertBanner", () => ({
  MassCrashAlertBanner: () => <i data-c="MassCrashAlertBanner" />,
}));
vi.mock("@/components/PollBannerNotice", () => ({
  PollBannerNotice: () => <i data-c="PollBannerNotice" />,
}));

import { ShellOverlaysBottom, ShellOverlaysTop, type ShellFlags } from "./ShellOverlays";
import * as Full from "./ShellOverlaysFull";

const base: ShellFlags = {
  light: false,
  pathname: "/",
  isWikiSubdomain: false,
  singleplayer: false,
  isNativeApp: false,
  isClientShell: false,
  isStoreApp: false,
  nativeStatusDock: false,
  initialPageCountry: null,
  typedWordmark: false,
};

function rendered(flags: ShellFlags): string[] {
  const html = renderToStaticMarkup(
    <>
      <ShellOverlaysTop {...flags} full={flags.light ? null : Full} />
      <ShellOverlaysBottom {...flags} full={flags.light ? null : Full} />
    </>
  );
  return [...html.matchAll(/data-c="([^"]+)"/g)].map((match) => match[1]);
}

const CHARACTER_GATES = [
  "StatAllocationGate",
  "WealthTierRepickGate",
  "SeasonRecapGate",
  "NominationChoicePrompt",
];

describe("shell overlays", () => {
  it("the full shell renders the shared navbar, footer and character gates", () => {
    const names = rendered(base);
    for (const name of [
      "LorsainNavbar",
      "LorsainFooter",
      "PollBannerNotice",
      "MaintenancePartialBanner",
      "MassCrashAlertBanner",
      "AuthConnectivityGate",
      ...CHARACTER_GATES,
    ]) {
      expect(names).toContain(name);
    }
  });

  it("the light shell keeps the public navbar and notices without signed-in chrome", () => {
    const names = rendered({ ...base, light: true });
    for (const name of [
      "LorsainNavbar",
      "PollBannerNotice",
      "MaintenancePartialBanner",
      "MassCrashAlertBanner",
      "AuthConnectivityGate",
    ]) {
      expect(names).toContain(name);
    }
    for (const name of ["LorsainFooter", ...CHARACTER_GATES]) {
      expect(names).not.toContain(name);
    }
  });

  it("keeps the shared navbar on the light shell sign-in and registration pages", () => {
    expect(rendered({ ...base, light: true, pathname: "/login" })).toContain("LorsainNavbar");
    expect(rendered({ ...base, light: true, pathname: "/register" })).toContain("LorsainNavbar");
    expect(rendered({ ...base, pathname: "/login" })).toContain("LorsainNavbar");
  });

  it("singleplayer keeps its own overlays and footer", () => {
    const names = rendered({ ...base, singleplayer: true });
    expect(names).toContain("TurnProgressToast");
    expect(names).toContain("SingleplayerGuide");
    expect(names).toContain("LorsainFooter");
  });

  it("the wiki subdomain renders no shared chrome", () => {
    const names = rendered({ ...base, isWikiSubdomain: true });
    expect(names).toEqual(["AuthConnectivityGate", ...CHARACTER_GATES]);
  });
});
