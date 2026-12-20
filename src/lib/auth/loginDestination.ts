/** Local post-sign-in destination. External return URLs are not accepted. */
export function loginDestination(
  _returnTo: string | null | undefined,
  user: { role: string; isAdmin: boolean; hasCompletedSetup: boolean }
): string {
  return user.role === "player" && !user.isAdmin && !user.hasCompletedSetup
    ? "/create-character"
    : "/profile";
}
