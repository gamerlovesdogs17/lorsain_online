import { z } from "zod";

export const BACKGROUND_ARCHETYPES = [
  { id: "trade_union_organiser", label: "Trade union organiser" },
  { id: "local_council_veteran", label: "Local council veteran" },
  { id: "academic_adviser", label: "Academic adviser" },
  { id: "journalist_communicator", label: "Journalist / communicator" },
  { id: "business_owner", label: "Business owner" },
  { id: "civil_servant", label: "Civil servant" },
  { id: "lawyer", label: "Lawyer" },
  { id: "farmer_rural_advocate", label: "Farmer / rural advocate" },
  { id: "military_veteran", label: "Military veteran" },
  { id: "community_organiser", label: "Community organiser" },
  { id: "physician", label: "Physician" },
  { id: "teacher", label: "Teacher" },
  { id: "engineer", label: "Engineer" },
  { id: "faith_community_leader", label: "Faith community leader" },
  { id: "student_activist", label: "Student activist" },
] as const;

export const BackgroundArchetypeSchema = z.enum([
  "trade_union_organiser",
  "local_council_veteran",
  "academic_adviser",
  "journalist_communicator",
  "business_owner",
  "civil_servant",
  "lawyer",
  "farmer_rural_advocate",
  "military_veteran",
  "community_organiser",
  "physician",
  "teacher",
  "engineer",
  "faith_community_leader",
  "student_activist",
]);
export type BackgroundArchetype = z.infer<typeof BackgroundArchetypeSchema>;

export function backgroundLabel(id: string | null | undefined): string {
  if (!id) return "Not stated";
  const hit = BACKGROUND_ARCHETYPES.find((b) => b.id === id);
  return hit?.label ?? id.replaceAll("_", " ");
}

export const GenderSchema = z.enum(["male", "female", "other"]);
export type Gender = z.infer<typeof GenderSchema>;

export const GENDER_OPTIONS = [
  { id: "male" as const, label: "Male" },
  { id: "female" as const, label: "Female" },
  { id: "other" as const, label: "Other" },
];

export function genderLabel(id: string | null | undefined): string {
  if (!id) return "Not stated";
  const hit = GENDER_OPTIONS.find((g) => g.id === id);
  return hit?.label ?? id;
}

export const CreatePoliticianSchema = z.object({
  fullName: z.string().min(2).max(80).trim(),
  birthYear: z.number().int().min(1940).max(2008),
  gender: GenderSchema,
  partyId: z.string().min(1),
  factionId: z.string().min(1).optional(),
  homeConstituencyId: z.string().regex(/^C\d{3}$/),
  background: BackgroundArchetypeSchema,
  bio: z.string().max(500).optional(),
  /**
   * Optional initial personal positions (internal −1..+1).
   * Null/omitted issues stay unset. Never triggers ideology-change penalties.
   */
  positions: z
    .record(z.string(), z.number().min(-1).max(1))
    .optional(),
});
export type CreatePoliticianInput = z.infer<typeof CreatePoliticianSchema>;

export const RelationshipSignalSchema = z.enum([
  "ally",
  "friendly",
  "neutral",
  "wary",
  "rival",
  "unknown",
]);
export type RelationshipSignal = z.infer<typeof RelationshipSignalSchema>;

export const RelationshipBandSchema = z.enum(["strong", "moderate", "weak", "unknown"]);
export type RelationshipBand = z.infer<typeof RelationshipBandSchema>;
