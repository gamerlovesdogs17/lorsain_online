/** Canonical staff-account guard for moderator tools. */
import { resolveStaffRole, type StaffAccountShape } from "./rules";

export type ModeratorActionDecision =
  { allowed: true } | { allowed: false; error: string; reason: "admin_target" | "staff_target" };

/**
 * Moderators may act on ordinary accounts only. Administrator accounts are
 * protected from every moderator tool, including legacy flag-only admins, and
 * only administrators may act on other staff accounts.
 */
export function moderatorAccountActionDecision(
  actor: StaffAccountShape | null | undefined,
  target: StaffAccountShape | null | undefined
): ModeratorActionDecision {
  const targetRole = resolveStaffRole(target);
  if (targetRole === "admin") {
    return {
      allowed: false,
      error: "Cannot perform actions on admin accounts",
      reason: "admin_target",
    };
  }
  if (resolveStaffRole(actor) !== "admin" && targetRole !== null) {
    return {
      allowed: false,
      error: "Moderators cannot perform actions on staff accounts",
      reason: "staff_target",
    };
  }
  return { allowed: true };
}
