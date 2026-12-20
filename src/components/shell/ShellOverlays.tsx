import type { ComponentType } from "react";
import { AuthConnectivityGate } from "@/components/AuthConnectivityGate";
import { MaintenancePartialBanner } from "@/components/MaintenancePartialBanner";
import { MassCrashAlertBanner } from "@/components/MassCrashAlertBanner";
import { LorsainNavbar } from "@/components/lorsain/LorsainNavbar";
import { LorsainFooter } from "@/components/lorsain/LorsainFooter";
import { PollBannerNotice } from "@/components/PollBannerNotice";
import type { CountryId } from "@/lib/constants/countries";

export interface ShellFlags {
  /** Anonymous visit on a light path: render only what those pages use. */
  light: boolean;
  pathname: string;
  isWikiSubdomain: boolean;
  singleplayer: boolean;
  isNativeApp: boolean;
  isClientShell: boolean;
  isStoreApp: boolean;
  nativeStatusDock: boolean;
  displayMode?: "focused" | "classic";
  initialPageCountry: CountryId | null;
  typedWordmark: boolean;
}

/**
 * The overlays only a full shell renders, loaded by the layout with a dynamic
 * import so a light-shell page never downloads their code. See
 * `ShellOverlaysFull`.
 */
export interface ShellFullParts {
  TopLead: ComponentType<ShellFlags>;
  TopGates: ComponentType<ShellFlags>;
  Bottom: ComponentType<ShellFlags>;
}

/** Always-mounted chrome that sits before `<main>`. */
export function ShellOverlaysTop({
  full,
  ...flags
}: ShellFlags & { full?: ShellFullParts | null }) {
  const { light, isWikiSubdomain } = flags;
  // The shared navy navigation is part of the public identity on every page,
  // including the light shell (landing, sign-in and registration).
  const showNavbar =
    !isWikiSubdomain && flags.pathname !== "/maintenance" && flags.pathname !== "/banned";
  return (
    <>
      {showNavbar && <LorsainNavbar />}
      {full && <full.TopLead {...flags} />}
      {!isWikiSubdomain && <MassCrashAlertBanner />}
      {!isWikiSubdomain && <MaintenancePartialBanner />}
      {/* Admin-controlled survey strip. Not auth-gated: it must reach signed-out
          visitors too. */}
      {!isWikiSubdomain && <PollBannerNotice />}
      <AuthConnectivityGate />
      {full && <full.TopGates {...flags} />}
    </>
  );
}

/** Always-mounted chrome that sits after `<main>`. */
export function ShellOverlaysBottom({
  full,
  ...flags
}: ShellFlags & { full?: ShellFullParts | null }) {
  const showFooter =
    !flags.isWikiSubdomain && flags.pathname !== "/maintenance" && flags.pathname !== "/banned";
  return (
    <>
      {showFooter && <LorsainFooter />}
      {full ? <full.Bottom {...flags} /> : null}
    </>
  );
}
