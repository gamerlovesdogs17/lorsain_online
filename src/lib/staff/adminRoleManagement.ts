/**
 * Administrator promotion and revocation for existing accounts.
 *
 * Every change locks a shared revision document first, re-checks the acting
 * administrator and the remaining usable administrator count inside one
 * transaction, and revokes the target's sessions. Audit logging runs only
 * after the transaction commits.
 */
import { ObjectId, type Db, type Filter } from "mongodb";
import type { User } from "@/lib/db/types/user";
import { createAdminLog } from "@/lib/adminLog";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { invalidateCachedUser } from "@/lib/auth/userDocCache";
import { countersCollection } from "@/lib/db/repositories/counters";
import { usersCollection } from "@/lib/db/repositories/users";
import { adminConfirmationMatches, planAdminGrant, planAdminRevoke } from "@/lib/staff/grantRules";
import { resolveStaffRole, type StaffAccountShape } from "@/lib/staff/rules";

const STAFF_ROLE_LOCK_ID = "staffRoleLock";
const ADMIN_OR: Filter<User>[] = [{ isAdmin: true }, { role: "admin" }];
const ADMIN_FILTER: Filter<User> = { $or: ADMIN_OR };

export interface AdministratorView {
  userId: string;
  username: string;
  email: string;
  role: User["role"];
  isAdmin: boolean;
  isBanned: boolean;
  usable: boolean;
  adminSince: string | null;
  createdAt: string | null;
}

export interface AdminAccountCandidate {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  role: User["role"];
  isAdmin: boolean;
  isBanned: boolean;
}

export interface AdminRoleActor extends StaffAccountShape {
  userId: string;
  username: string;
}

export interface ChangeAdministratorInput {
  actor: AdminRoleActor;
  action: "grant" | "revoke";
  userId: string;
  username: string;
  email: string;
  confirmation: string;
}

export interface AdminRoleChangeOutcome {
  status: number;
  body: Record<string, unknown>;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function adminView(row: User): AdministratorView {
  return {
    userId: row._id.toHexString(),
    username: row.username,
    email: row.email,
    role: row.role,
    isAdmin: row.isAdmin === true || row.role === "admin",
    isBanned: row.isBanned === true,
    usable: row.isBanned !== true && (row.isAdmin === true || row.role === "admin"),
    adminSince: row.adminSince instanceof Date ? row.adminSince.toISOString() : null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : null,
  };
}

/** Current administrator accounts, including banned rows that still hold a flag. */
export async function listAdministrators(db: Db): Promise<AdministratorView[]> {
  const rows = await usersCollection(db)
    .find(ADMIN_FILTER, {
      projection: {
        username: 1,
        email: 1,
        role: 1,
        isAdmin: 1,
        isBanned: 1,
        adminSince: 1,
        createdAt: 1,
      },
    })
    .sort({ adminSince: 1, createdAt: 1 })
    .limit(200)
    .toArray();
  return rows.map(adminView);
}

/** Find existing accounts to promote by username, email or display name. */
export async function lookupAdminCandidates(
  db: Db,
  query: string
): Promise<AdminAccountCandidate[]> {
  const term = query.trim().slice(0, 80);
  if (term.length < 2) return [];
  const pattern = new RegExp(escapeRegex(term), "i");
  const rows = await usersCollection(db)
    .find(
      { $or: [{ username: pattern }, { email: pattern }, { displayName: pattern }] },
      {
        projection: {
          username: 1,
          email: 1,
          displayName: 1,
          role: 1,
          isAdmin: 1,
          isBanned: 1,
        },
      }
    )
    .sort({ username: 1 })
    .limit(10)
    .toArray();
  return rows.map((row) => ({
    userId: row._id.toHexString(),
    username: row.username,
    email: row.email,
    displayName: row.displayName ?? row.username,
    role: row.role,
    isAdmin: row.isAdmin === true || row.role === "admin",
    isBanned: row.isBanned === true,
  }));
}

/**
 * Grant or revoke administrator access. The acting account must still be a
 * usable administrator when the transaction runs, not only at route entry.
 */
export async function changeAdministrator(
  db: Db,
  input: ChangeAdministratorInput
): Promise<AdminRoleChangeOutcome> {
  if (resolveStaffRole(input.actor) !== "admin") {
    return {
      status: 403,
      body: { error: "Only an administrator can change administrator roles." },
    };
  }
  if (!ObjectId.isValid(input.actor.userId) || !ObjectId.isValid(input.userId)) {
    return { status: 400, body: { error: "Account identifier is not valid." } };
  }
  const actorId = new ObjectId(input.actor.userId);
  const targetId = new ObjectId(input.userId);
  const now = new Date();

  const outcome = await withAtomicStatusResult(db, async (tx) => {
    await countersCollection<{ _id: string; revision?: number }>(tx).updateOne(
      { _id: STAFF_ROLE_LOCK_ID },
      { $inc: { revision: 1 } },
      { upsert: true }
    );

    const actingAdmin = await usersCollection(tx).findOne(
      { _id: actorId, isBanned: { $ne: true }, $or: ADMIN_OR },
      { projection: { _id: 1 } }
    );
    if (!actingAdmin) {
      return {
        status: 403,
        body: { error: "Administrator authority is no longer active." },
      };
    }

    const target = await usersCollection(tx).findOne({ _id: targetId });
    if (!target) return { status: 404, body: { error: "Account not found." } };

    const sameUsername =
      target.username.trim().toLowerCase() === input.username.trim().toLowerCase();
    const sameEmail = target.email.trim().toLowerCase() === input.email.trim().toLowerCase();
    if (!sameUsername || !sameEmail) {
      return {
        status: 400,
        body: { error: "Account username and email do not match the selected account." },
      };
    }
    if (!adminConfirmationMatches(target, input.confirmation)) {
      return {
        status: 400,
        body: { error: "Type the account username exactly to confirm this change." },
      };
    }

    if (input.action === "grant") {
      const plan = planAdminGrant(target);
      if (!plan.ok) return { status: plan.status, body: { error: plan.error } };
      const updated = await usersCollection(tx).updateOne(
        { _id: targetId, isBanned: { $ne: true } },
        {
          $set: {
            role: "admin",
            isAdmin: true,
            adminSince: now,
            updatedAt: now,
          },
          $unset: { moderatorSince: "", juniorDevSince: "" },
          $max: { authRevokedAt: now },
        }
      );
      if (updated.matchedCount !== 1) {
        return {
          status: 409,
          body: { error: "Account changed before the role could be granted." },
        };
      }
      return {
        status: 200,
        body: {
          success: true,
          action: "grant",
          userId: targetId.toHexString(),
          username: target.username,
          message: `${target.username} is now an administrator. Sign in again to use administrator tools.`,
        },
      };
    }

    const remainingUsableAdmins = await usersCollection(tx).countDocuments({
      _id: { $ne: targetId },
      isBanned: { $ne: true },
      $or: ADMIN_OR,
    });
    const plan = planAdminRevoke(target, remainingUsableAdmins);
    if (!plan.ok) return { status: plan.status, body: { error: plan.error } };
    const updated = await usersCollection(tx).updateOne(
      { _id: targetId, $or: ADMIN_OR },
      {
        $set: { role: "player", isAdmin: false, updatedAt: now },
        $unset: { adminSince: "", moderatorSince: "", juniorDevSince: "" },
        $max: { authRevokedAt: now },
      }
    );
    if (updated.matchedCount !== 1) {
      return {
        status: 409,
        body: { error: "Administrator access changed before it could be revoked." },
      };
    }
    return {
      status: 200,
      body: {
        success: true,
        action: "revoke",
        userId: targetId.toHexString(),
        username: target.username,
        message: `${target.username} is no longer an administrator.`,
      },
    };
  });

  if (outcome.status >= 200 && outcome.status < 300) {
    invalidateCachedUser(input.userId);
    invalidateCachedUser(input.actor.userId);
    await createAdminLog({
      category: "account",
      action: input.action === "grant" ? "admin_assigned" : "admin_revoked",
      username: String(outcome.body.username ?? input.username),
      adminUsername: input.actor.username,
      details:
        input.action === "grant" ? "Granted administrator role" : "Revoked administrator role",
    });
  }
  return outcome;
}
