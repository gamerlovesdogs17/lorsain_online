/**
 * Regression: QA fixture upsert must not demote elevated account roles.
 * Run: node --test scripts/qa-fixture-role-merge.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";

function mergeAccountRole(existingRole, desiredRole) {
  const rank = { player: 0, moderator: 1, admin: 2, owner: 3 };
  const e = rank[existingRole] ?? 0;
  const d = rank[desiredRole] ?? 0;
  return d >= e ? desiredRole : existingRole;
}

test("reseed does not demote admin to player", () => {
  assert.equal(mergeAccountRole("admin", "player"), "admin");
});

test("reseed restores demoted fixture admin", () => {
  assert.equal(mergeAccountRole("player", "admin"), "admin");
});

test("reseed never demotes owner", () => {
  assert.equal(mergeAccountRole("owner", "admin"), "owner");
  assert.equal(mergeAccountRole("owner", "player"), "owner");
});
