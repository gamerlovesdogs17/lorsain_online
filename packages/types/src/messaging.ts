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

export const ReplyToStatementSchema = z.object({
  body: z.string().trim().min(1).max(MAX_STATEMENT_BODY),
});
export type ReplyToStatementInput = z.infer<typeof ReplyToStatementSchema>;

export const CreateGroupThreadSchema = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(["party", "faction", "coalition", "custom"]),
  scopeId: z.string().uuid().optional().nullable(),
  participantPoliticianIds: z.array(z.string().uuid()).max(19),
  defaultChannel: z.enum(["ic", "ooc"]).default("ic"),
});
export type CreateGroupThreadInput = z.infer<typeof CreateGroupThreadSchema>;

export const PostThreadMessageSchema = z.object({
  body: z.string().trim().min(1).max(MAX_MESSAGE_BODY),
  channel: z.enum(["ic", "ooc"]).default("ic"),
});
export type PostThreadMessageInput = z.infer<typeof PostThreadMessageSchema>;

export const SetPresenceVisibilitySchema = z.object({
  showOnline: z.boolean(),
  appearOffline: z.boolean().optional(),
});
