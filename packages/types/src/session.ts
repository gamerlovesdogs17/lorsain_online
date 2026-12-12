import { z } from "zod";
import { AccountRoleSchema } from "./auth";

export const SessionPoliticianSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  slug: z.string(),
  partyShort: z.string().nullable(),
  partyColor: z.string().nullable(),
  constituencyId: z.string().nullable(),
  officeLabel: z.string().nullable(),
  hasUploadedPortrait: z.boolean(),
});

export const SessionContextSchema = z.object({
  accountId: z.string().uuid(),
  username: z.string(),
  role: AccountRoleSchema,
  emailVerified: z.boolean(),
  politician: SessionPoliticianSchema.nullable(),
  presenceVisibility: z.enum(["online", "away", "invisible"]),
  gameDate: z.string(),
  lastTickAt: z.string().datetime().nullable(),
});
export type SessionContext = z.infer<typeof SessionContextSchema>;