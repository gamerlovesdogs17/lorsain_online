/**
 * Presentation-only preference: whether admins see contextual admin chrome
 * on ordinary gameplay pages. Defaults to enabled. Never alters authorization.
 */
export function showAdminControlsFromSettings(settings: unknown): boolean {
  if (!settings || typeof settings !== "object") return true;
  const raw = (settings as Record<string, unknown>).showAdminControls;
  if (raw === false || raw === "false" || raw === 0) return false;
  return true;
}
