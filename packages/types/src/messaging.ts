import { z } from "zod";

/** Keep in sync with WORLD_CONFIG.communication (content package). */
const MAX_MESSAGE_BODY = 4000;
const MAX_STATEMENT_BODY = 2000;

export const SendPrivateMessageSchema = z.object({
  recipientPoliticianId: z.string().uuid(),
  subject: z.string().trim().max(120).optional().nullable(),
  body: z.string().trim().min(1).max(MAX_MESSAGE_BODY),
  /** In-character political discussion vs out-of-character coordination. */
  channel: z.enum(["ic", "ooc"]).default("ic"),
});
export type SendPrivateMessageInput = z.infer<typeof SendPrivateMessageSchema>;

export const PublishStatementSchema = z.object({
  body: z.string().trim().min(1).max(MAX_STATEMENT_BODY),
  audience: z.enum(["public", "party"]).default("public"),
});
export type PublishStatementInput = z.infer<typeof PublishStatementSchema>;

export const SetPresenceVisibilitySchema = z.object({
  showOnline: z.boolean(),
  appearOffline: z.boolean().optional(),
});
