/** Native professional backgrounds used by Terena's political and nomination records. */
export const TERENA_POLITICAL_BACKGROUNDS = [
  "law",
  "local government",
  "business",
  "civil service",
  "nonprofit/advocacy",
  "agriculture",
  "journalism/media",
  "military/veteran",
  "unions",
  "academia",
  "medicine",
  "education",
] as const;

export type TerenaPoliticalBackground = (typeof TERENA_POLITICAL_BACKGROUNDS)[number];

function hashIdentity(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Assign a natively generated person a background. A successor keeps their
 * predecessor's background so union and provincial colleges keep continuity.
 */
export function terenaGeneratedPoliticalBackground(input: {
  identity: string;
  predecessorBackground?: string | null;
}): TerenaPoliticalBackground {
  if (
    input.predecessorBackground &&
    (TERENA_POLITICAL_BACKGROUNDS as readonly string[]).includes(input.predecessorBackground)
  )
    return input.predecessorBackground as TerenaPoliticalBackground;
  if (!input.identity) throw new Error("Generated political background requires a native identity");
  return TERENA_POLITICAL_BACKGROUNDS[
    hashIdentity(input.identity) % TERENA_POLITICAL_BACKGROUNDS.length
  ];
}
