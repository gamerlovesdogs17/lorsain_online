import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";

const mocks = vi.hoisted(() => ({ createAdminLog: vi.fn(async () => {}) }));
vi.mock("@/lib/adminLog", () => mocks);

import {
  changeAdministrator,
  listAdministrators,
  lookupAdminCandidates,
  type AdminRoleActor,
} from "./adminRoleManagement";
import type { User } from "@/lib/db/types/user";

const leadId = new ObjectId();
const secondId = new ObjectId();
const playerId = new ObjectId();
const bannedId = new ObjectId();
const legacyFlagId = new ObjectId();

function account(id: ObjectId, username: string, overrides: Record<string, unknown> = {}) {
  return {
    _id: id,
    email: `${username}@example.com`,
    username,
    displayName: username,
    password: "hash",
    role: "player",
    hasCompletedSetup: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

const lead = account(leadId, "leadadmin", {
  role: "admin",
  isAdmin: true,
  adminSince: new Date("2026-02-01T00:00:00Z"),
});
const second = account(secondId, "secondadmin", {
  role: "admin",
  isAdmin: true,
  adminSince: new Date("2026-03-01T00:00:00Z"),
});
const player = account(playerId, "citizen", { role: "player" });
const banned = account(bannedId, "bannedadmin", {
  role: "admin",
  isAdmin: true,
  isBanned: true,
});
const legacyFlag = account(legacyFlagId, "legacyflag", {
  role: "moderator",
  isAdmin: true,
  moderatorSince: new Date("2026-01-15T00:00:00Z"),
});

const actor = (id: ObjectId, username: string): AdminRoleActor => ({
  userId: id.toHexString(),
  username,
  role: "admin",
  isAdmin: true,
});

function fixture() {
  const state = createTransactionalMemoryDb();
  state.memory.seed("users", [lead, second, player, banned, legacyFlag]);
  return state;
}

function findUser(memory: ReturnType<typeof createTransactionalMemoryDb>["memory"], id: ObjectId) {
  return memory.collection("users").docs.find((doc) => String(doc._id) === id.toHexString()) as
    Record<string, unknown> | undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("administrator directory", () => {
  it("lists admins by role or flag, including banned and legacy rows", async () => {
    const { db } = fixture();
    const rows = await listAdministrators(db);
    expect(rows.map((row) => row.username).sort()).toEqual(
      ["bannedadmin", "leadadmin", "legacyflag", "secondadmin"].sort()
    );
    expect(rows.find((row) => row.username === "bannedadmin")?.usable).toBe(false);
    expect(rows.find((row) => row.username === "legacyflag")?.isAdmin).toBe(true);
  });

  it("looks up accounts by trimmed text and refuses tiny terms", async () => {
    const { db } = fixture();
    expect(await lookupAdminCandidates(db, "c")).toEqual([]);
    const byEmail = await lookupAdminCandidates(db, "citizen@example");
    expect(byEmail.map((row) => row.userId)).toEqual([playerId.toHexString()]);
    expect(byEmail[0]).toMatchObject({ username: "citizen", isAdmin: false });
    expect(await lookupAdminCandidates(db, ".*")).toEqual([]);
    const literal = await lookupAdminCandidates(db, "citizen@");
    expect(literal).toHaveLength(1);
  });
});

describe("administrator promotion and revocation", () => {
  it("promotes a player with exact identification and confirmation", async () => {
    const { db, memory } = fixture();
    const outcome = await changeAdministrator(db, {
      actor: actor(leadId, "leadadmin"),
      action: "grant",
      userId: playerId.toHexString(),
      username: "Citizen",
      email: " CITIZEN@example.com ",
      confirmation: "citizen",
    });
    expect(outcome.status).toBe(200);
    const row = findUser(memory, playerId);
    expect(row).toMatchObject({ role: "admin", isAdmin: true });
    expect(row?.adminSince).toBeInstanceOf(Date);
    expect(row?.authRevokedAt).toBeInstanceOf(Date);
    expect(mocks.createAdminLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "admin_assigned",
        username: "citizen",
        adminUsername: "leadadmin",
      })
    );
  });

  it("refuses to promote a legacy moderator account that already carries the admin flag", async () => {
    const { db, memory } = fixture();
    const outcome = await changeAdministrator(db, {
      actor: actor(leadId, "leadadmin"),
      action: "grant",
      userId: legacyFlagId.toHexString(),
      username: "legacyflag",
      email: "legacyflag@example.com",
      confirmation: "legacyflag",
    });
    expect(outcome.status).toBe(400);
    expect(findUser(memory, legacyFlagId)?.role).toBe("moderator");
  });

  it("refuses mismatched account details, wrong confirmation and non-admin actors", async () => {
    const { db, memory } = fixture();
    const base = {
      actor: actor(leadId, "leadadmin"),
      action: "grant" as const,
      userId: playerId.toHexString(),
      username: "citizen",
      email: "citizen@example.com",
      confirmation: "citizen",
    };
    expect((await changeAdministrator(db, { ...base, email: "other@example.com" })).status).toBe(
      400
    );
    expect((await changeAdministrator(db, { ...base, username: "someone" })).status).toBe(400);
    expect((await changeAdministrator(db, { ...base, confirmation: "not-citizen" })).status).toBe(
      400
    );
    const playerActor = { ...base, actor: actor(playerId, "citizen") };
    expect((await changeAdministrator(db, playerActor)).status).toBe(403);
    const staleActor = { ...base, actor: actor(bannedId, "bannedadmin") };
    expect((await changeAdministrator(db, staleActor)).status).toBe(403);
    expect(findUser(memory, playerId)?.role).toBe("player");
    expect(mocks.createAdminLog).not.toHaveBeenCalled();
  });

  it("refuses to promote an existing administrator or a banned account", async () => {
    const { db } = fixture();
    const existing = await changeAdministrator(db, {
      actor: actor(leadId, "leadadmin"),
      action: "grant",
      userId: secondId.toHexString(),
      username: "secondadmin",
      email: "secondadmin@example.com",
      confirmation: "secondadmin",
    });
    expect(existing.status).toBe(400);
    const bannedGrant = await changeAdministrator(db, {
      actor: actor(leadId, "leadadmin"),
      action: "grant",
      userId: bannedId.toHexString(),
      username: "bannedadmin",
      email: "bannedadmin@example.com",
      confirmation: "bannedadmin",
    });
    expect(bannedGrant.status).toBe(400);
  });

  it("revokes another administrator without changing the acting administrator", async () => {
    const { db, memory } = fixture();
    const outcome = await changeAdministrator(db, {
      actor: actor(leadId, "leadadmin"),
      action: "revoke",
      userId: secondId.toHexString(),
      username: "secondadmin",
      email: "secondadmin@example.com",
      confirmation: "secondadmin",
    });
    expect(outcome.status).toBe(200);
    const revoked = findUser(memory, secondId);
    expect(revoked).toMatchObject({ role: "player", isAdmin: false });
    expect(revoked?.authRevokedAt).toBeInstanceOf(Date);
    expect(revoked?.adminSince).toBeUndefined();
    expect(findUser(memory, leadId)?.role).toBe("admin");
    expect(mocks.createAdminLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin_revoked", username: "secondadmin" })
    );
  });

  it("refuses to remove the last usable administrator, including a banned namesake", async () => {
    const { db, memory } = fixture();
    memory
      .collection("users")
      .docs.splice(
        0,
        memory.collection("users").docs.length,
        account(new ObjectId(), "onlyadmin", { role: "admin", isAdmin: true }),
        banned
      );
    const onlyId = new ObjectId(
      String(memory.collection("users").docs.find((doc) => doc.username === "onlyadmin")?._id)
    );
    const self = await changeAdministrator(db, {
      actor: actor(onlyId, "onlyadmin"),
      action: "revoke",
      userId: onlyId.toHexString(),
      username: "onlyadmin",
      email: "onlyadmin@example.com",
      confirmation: "onlyadmin",
    });
    expect(self.status).toBe(409);
    expect(findUser(memory, onlyId)).toMatchObject({ role: "admin", isAdmin: true });
    expect(mocks.createAdminLog).not.toHaveBeenCalled();
  });

  it("allows self-demotion while another usable administrator remains", async () => {
    const { db, memory } = fixture();
    const outcome = await changeAdministrator(db, {
      actor: actor(leadId, "leadadmin"),
      action: "revoke",
      userId: leadId.toHexString(),
      username: "leadadmin",
      email: "leadadmin@example.com",
      confirmation: "leadadmin",
    });
    expect(outcome.status).toBe(200);
    expect(findUser(memory, leadId)?.role).toBe("player");
    expect(findUser(memory, secondId)?.role).toBe("admin");
  });

  it("serializes concurrent revocations and leaves one usable administrator", async () => {
    const { db, memory } = fixture();
    memory.collection("users").docs.splice(0, memory.collection("users").docs.length, lead, second);
    const [first, secondAttempt] = await Promise.all([
      changeAdministrator(db, {
        actor: actor(leadId, "leadadmin"),
        action: "revoke",
        userId: secondId.toHexString(),
        username: "secondadmin",
        email: "secondadmin@example.com",
        confirmation: "secondadmin",
      }),
      changeAdministrator(db, {
        actor: actor(secondId, "secondadmin"),
        action: "revoke",
        userId: leadId.toHexString(),
        username: "leadadmin",
        email: "leadadmin@example.com",
        confirmation: "leadadmin",
      }),
    ]);
    const statuses = [first.status, secondAttempt.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 403]);
    const admins = memory
      .collection("users")
      .docs.filter((doc) => (doc as unknown as User).isAdmin === true);
    expect(admins).toHaveLength(1);
    expect(mocks.createAdminLog).toHaveBeenCalledTimes(1);
  });
});
