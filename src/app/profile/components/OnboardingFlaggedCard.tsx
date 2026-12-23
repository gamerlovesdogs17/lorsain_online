"use client";

import { NewPlayerBanner } from "./OnboardingCard";
import { OnboardingChecklist, type OnboardingChecklistProps } from "./OnboardingChecklist";

/**
 * New-player onboarding card. The canonical checklist is shown by default for
 * every new character; analytics consent or a feature-flag assignment must not
 * hide the only in-product guide to joining a party, campaigning and filing.
 * The compact banner remains the fallback when no checklist was derived.
 */
export function OnboardingFlaggedCard({
  checklist,
  bannerDismissed,
}: {
  checklist: OnboardingChecklistProps | null;
  bannerDismissed: boolean;
}) {
  if (checklist) return <OnboardingChecklist {...checklist} />;
  return bannerDismissed ? null : <NewPlayerBanner />;
}
