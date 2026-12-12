import { z } from "zod";

export const BackgroundArchetypeSchema = z.enum([
  "trade_union_organiser",
  "local_council_veteran",
  "academic_adviser",
  "journalist_communicator",
]);
export type BackgroundArchetype = z.infer<typeof BackgroundArchetypeSchema>;

export const CreatePoliticianSchema = z.object({
  fullName: z.string().min(2).max(80).trim(),
  birthYear: z.number().int().min(1940).max(2008),
  gender: z.string().max(40).optional(),
  partyId: z.string().min(1),
  factionId: z.string().min(1).optional(),
  homeConstituencyId: z.string().regex(/^C\d{3}$/),
  background: BackgroundArchetypeSchema,
  bio: z.string().max(500).optional(),
});
export type CreatePoliticianInput = z.infer<typeof CreatePoliticianSchema>;

export const RelationshipSignalSchema = z.enum([
  "ally", "friendly", "neutral", "wary", "rival", "unknown",
]);
export type RelationshipSignal = z.infer<typeof RelationshipSignalSchema>;

export const RelationshipBandSchema = z.enum(["strong", "moderate", "weak", "unknown"]);
export type RelationshipBand = z.infer<typeof RelationshipBandSchema>;