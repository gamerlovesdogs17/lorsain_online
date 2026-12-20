import {
  DeferredNominationChoicePrompt,
  DeferredSeasonRecapGate,
  DeferredSingleplayerGuide,
  DeferredStatAllocationGate,
  DeferredTurnProgressToast,
  DeferredWealthTierRepickGate,
} from "@/components/DeferredShellOverlays";
import { LorsainFooter } from "@/components/lorsain/LorsainFooter";
import type { ShellFlags } from "./ShellOverlays";

/**
 * Full-shell overlays after the Lorsain redesign. Player-facing ads, the
 * inherited status dock and floating support widgets are deliberately absent.
 */

export function TopLead(_flags: ShellFlags) {
  return null;
}

/** Sits after the banners. Character gates stay because they protect native flows. */
export function TopGates() {
  return (
    <>
      <DeferredStatAllocationGate />
      <DeferredWealthTierRepickGate />
      <DeferredSeasonRecapGate />
      <DeferredNominationChoicePrompt />
    </>
  );
}

/** Sits after `<main>`. */
export function Bottom({ isWikiSubdomain, singleplayer }: ShellFlags) {
  return (
    <>
      {!isWikiSubdomain && <LorsainFooter />}
      {!isWikiSubdomain && singleplayer && <DeferredTurnProgressToast />}
      {!isWikiSubdomain && singleplayer && <DeferredSingleplayerGuide />}
    </>
  );
}
