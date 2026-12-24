/**
 * Mutating routes that do not enter the durable world-mutation custody scope.
 * Key: `<route file> <METHOD>`. Keep the list limited to auth-session routes
 * that must stay reachable for maintenance recovery.
 */
export const EXEMPT_MUTATION_CUSTODY_ROUTES: Record<string, string> = {
  "src/app/api/auth/login/route.ts POST":
    "Credential sign-in creates a session and must stay reachable for administrator recovery during maintenance.",
  "src/app/api/auth/logout/route.ts POST":
    "Session revocation and cookie clearing only; it does not change game-world state.",
};
