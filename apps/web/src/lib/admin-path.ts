/**
 * Configurable unlisted admin UI path.
 * Obscurity is not the security boundary  -  requireAdmin still gates /api/admin/*.
 */

const DEFAULT_ADMIN_PATH = "/admin";

export function getAdminPath(): string {
  const raw = (process.env.ADMIN_PATH ?? DEFAULT_ADMIN_PATH).trim();
  if (!raw || raw === "/") return DEFAULT_ADMIN_PATH;
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  return withSlash.replace(/\/+$/, "") || DEFAULT_ADMIN_PATH;
}

export function isDefaultAdminPath(): boolean {
  return getAdminPath() === DEFAULT_ADMIN_PATH;
}

/** Canonical filesystem route that hosts the admin panel. */
export const ADMIN_INTERNAL_PATH = DEFAULT_ADMIN_PATH;
