/**
 * Shared login denial policy  -  banned accounts never receive a session.
 * Suspended accounts may log in so they can appeal / adjust settings.
 */
export function loginDeniedReason(account: {
  isBanned?: boolean | null;
  deletedAt?: Date | string | null;
} | null): "invalid" | "banned" | null {
  if (!account) return "invalid";
  if (account.deletedAt) return "invalid";
  if (account.isBanned) return "banned";
  return null;
}
