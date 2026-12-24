import type { Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { isOnboardingDismissed, type TrackedOnboardingStepId } from "./checklist";

/**
 * Stamp a page-visit onboarding step when the first visit lands on a route that
 * redirects before a client tracker can mount. First visit wins, matching the
 * API handler used by OnboardingStepTracker.
 */
export async function recordOnboardingVisit(
  db: Db,
  character: Pick<Character, "_id" | "userId" | "onboarding" | "onboardingDismissed">,
  step: TrackedOnboardingStepId,
  now: Date = new Date()
): Promise<boolean> {
  if (isOnboardingDismissed(character)) return false;
  if (character.onboarding?.steps?.[step] !== undefined) return false;
  const updated = await charactersCollection(db).updateOne(
    {
      _id: character._id,
      userId: character.userId,
      [`onboarding.steps.${step}`]: { $exists: false },
    },
    { $set: { [`onboarding.steps.${step}`]: now, updatedAt: now } }
  );
  return updated.modifiedCount === 1;
}

/** Record the `read-wire` visit for a signed-in user's active character. */
export async function recordReadWireVisit(db: Db, userId: string): Promise<boolean> {
  const character = await getCharacterByUserId(db, userId);
  if (!character) return false;
  return recordOnboardingVisit(db, character, "read-wire");
}
