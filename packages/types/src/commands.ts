import { z } from "zod";
import { CreatePoliticianSchema } from "./politician";

export const CommandEnvelopeSchema = z.object({
  type: z.string().min(1),
  idempotencyKey: z.string().uuid(),
  payload: z.unknown(),
  clientSubmittedAt: z.string().datetime().optional(),
});
export type CommandEnvelope = z.infer<typeof CommandEnvelopeSchema>;

export const CreatePoliticianCommandSchema = z.object({
  type: z.literal("create_politician"),
  idempotencyKey: z.string().uuid(),
  payload: CreatePoliticianSchema,
});

export const SetPresenceSchema = z.object({
  visibility: z.enum(["online", "away", "invisible"]),
});
export type SetPresenceInput = z.infer<typeof SetPresenceSchema>;

export const PartyRoleSchema = z.enum(["leader", "deputy", "whip", "spokesperson", "member"]);
export type PartyRole = z.infer<typeof PartyRoleSchema>;

export const JoinPartySchema = z.object({
  partyId: z.string().uuid(),
  factionId: z.string().uuid().optional().nullable(),
});
export type JoinPartyInput = z.infer<typeof JoinPartySchema>;

export const LeavePartySchema = z.object({
  /** When true, remain without any party membership (true independent). */
  becomeUnaffiliated: z.boolean().optional().default(true),
});
export type LeavePartyInput = z.infer<typeof LeavePartySchema>;
