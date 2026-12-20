import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_PROFILES,
  validateProfile,
  buildLocalEnvironment,
  assertSupervisorIdentity,
  canRestart,
  assertApplicationIdentity,
  assertPlayableTerenaWorld,
  latestSourceChange,
  needsWebRestart,
  nodeVersionSupported,
} from "./rules.mjs";

const fixture = () => ({
  version: 1,
  database: "lorsain-2-vacant-rc-20261214",
  appPort: 3010,
  mongoPort: 27018,
  replicaSet: "rs0",
  bindHost: "127.0.0.1",
  dataDirectory: ".cache/rebase-mongo",
  freshStorage: false,
  maxRestarts: 2,
});

const terenaFixture = () => ({
  ...fixture(),
  database: DEFAULT_PROFILES.terena.database,
});

const playableMongo = () => ({
  initialized: true,
  world: {
    preset: "2028-default",
    currentTurn: 1,
    developmentInitialization: { version: 1 },
  },
  terena: { status: "active", enabledForPlayers: true },
});

test("local profiles exclude production, fixture worlds, remote hosts and path traversal", () => {
  assert.equal(validateProfile(fixture(), "qa").database, fixture().database);
  for (const change of [
    { database: "production" },
    { database: "lorsain-2-test-terena-mutated" },
    { bindHost: "0.0.0.0" },
    { mongoPort: 27017 },
    { replicaSet: "other" },
    { dataDirectory: "../production" },
    { dataDirectory: ".cache/../../production" },
    { appPort: 80 },
    { appPort: 3010.5 },
    { maxRestarts: 100 },
    { MONGODB_URI: "remote" },
  ])
    assert.throws(() => validateProfile({ ...fixture(), ...change }, "qa"));
  assert.throws(() => validateProfile(fixture(), "../qa"));
});

test("the default terena profile selects a qualified internal-alpha processing target", () => {
  assert.equal(validateProfile(terenaFixture(), "terena").id, "terena");
  assert.throws(() =>
    validateProfile({ ...fixture(), database: "lorsain-2-dev-terena" }, "terena")
  );
  assert.throws(() => validateProfile(fixture(), "terena"));
});

test("other profiles may still select their retained QA and fallback databases", () => {
  assert.equal(validateProfile(fixture(), "qa").database, "lorsain-2-vacant-rc-20261214");
  assert.equal(
    validateProfile({ ...fixture(), database: DEFAULT_PROFILES.fallback.database }, "fallback")
      .database,
    "lorsain-2-vacant-dev"
  );
});

test("local child environments retain QA auth and remove conflicting remote integrations", () => {
  const p = validateProfile(fixture(), "qa");
  const env = buildLocalEnvironment(
    {
      PATH: "local-bin",
      AUTH_SECRET: "inherited",
      MONGO_URL: "remote",
      DATABASE_URL: "remote",
      CRON_OWNER: "worker",
      NODE_OPTIONS: "--require=unexpected",
      SENTRY_AUTH_TOKEN: "external",
    },
    { AUTH_SECRET: "existing-qa-secret", DISCORD_TOKEN: "external", MONGODB_URI: "remote" },
    p
  );
  assert.equal(env.AUTH_SECRET, "existing-qa-secret");
  for (const key of [
    "MONGO_URL",
    "DATABASE_URL",
    "NODE_OPTIONS",
    "SENTRY_AUTH_TOKEN",
    "DISCORD_TOKEN",
  ])
    assert.equal(env[key], "");
  assert.equal(env.MONGODB_DB, fixture().database);
  assert.equal(env.NEXT_PUBLIC_BASE_URL, "http://127.0.0.1:3010");
  assert.equal(env.CRON_OWNER, "none");
  assert.equal(env.DISABLE_DEV_BACKGROUND, "1");
  assert.equal(env.PATH, "local-bin");
});

test("shutdown channels reject another repository and unknown supervisor identity", () => {
  const owner = { repoId: "our-repo", key: "web-3010", supervisorPid: 123 };
  assert.doesNotThrow(() => assertSupervisorIdentity(owner, "our-repo", "web-3010"));
  assert.throws(() => assertSupervisorIdentity(owner, "foreign-repo", "web-3010"));
  assert.throws(() => assertSupervisorIdentity(owner, "our-repo", "mongo-27018"));
  assert.throws(() =>
    assertSupervisorIdentity({ ...owner, supervisorPid: null }, "our-repo", "web-3010")
  );
});

test("crash restarts are bounded and stop intentions are respected", () => {
  const state = { desired: "running", restarts: 0, maxRestarts: 2 };
  assert.equal(canRestart(state, 1), true);
  assert.equal(canRestart({ ...state, restarts: 2 }, 1), false);
  assert.equal(canRestart({ ...state, desired: "stopped" }, 1), false);
  assert.equal(canRestart(state, 0), false);
});

test("an HTTP response is insufficient without the intended database and safety flags", () => {
  const p = validateProfile(fixture(), "qa");
  const healthy = {
    database: p.database,
    backgroundDisabled: true,
    cronOwner: "none",
    replicaSet: "rs0",
    writablePrimary: true,
  };
  assert.doesNotThrow(() => assertApplicationIdentity(healthy, p));
  for (const change of [
    { database: "other" },
    { cronOwner: "worker" },
    { backgroundDisabled: false },
    { replicaSet: "wrong" },
    { writablePrimary: false },
  ])
    assert.throws(() => assertApplicationIdentity({ ...healthy, ...change }, p));
});

test("the intended playable world must be initialized, admitted and qualified", () => {
  const p = validateProfile(terenaFixture(), "terena");
  assert.doesNotThrow(() => assertPlayableTerenaWorld(p, playableMongo()));
  for (const change of [
    { initialized: false },
    { world: { ...playableMongo().world, preset: "2019-default" } },
    { world: { ...playableMongo().world, developmentInitialization: null } },
    { terena: { status: "active", enabledForPlayers: false } },
    { terena: { status: "disabled", enabledForPlayers: true } },
    { terena: null },
  ])
    assert.throws(() => assertPlayableTerenaWorld(p, { ...playableMongo(), ...change }));
});

test("owned web processes restart when the profile or local source changes", () => {
  const p = validateProfile(terenaFixture(), "terena");
  const running = { owned: true, profile: "terena", childPid: 42, sourceChangedAt: 100 };
  assert.equal(needsWebRestart(running, p, 100), null);
  assert.match(needsWebRestart({ ...running, profile: "qa" }, p, 100), /profile changed/);
  assert.match(needsWebRestart(running, p, 101), /source code changed/);
  assert.match(needsWebRestart({ ...running, sourceChangedAt: undefined }, p, 100), /source/);
  assert.match(needsWebRestart({ ...running, childPid: null }, p, 100), /not running/);
  assert.equal(needsWebRestart({ owned: false }, p, 100), null);
});

test("source change detection includes unpublished files and ignores runtime caches", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lorsain-source-"));
  try {
    fs.mkdirSync(path.join(folder, "src"));
    const source = path.join(folder, "src", "page.ts");
    fs.writeFileSync(source, "export default 1;\n");
    const first = latestSourceChange(folder);
    assert.ok(first > 0);
    fs.mkdirSync(path.join(folder, ".cache"));
    fs.writeFileSync(path.join(folder, ".cache", "ignored.txt"), "cache");
    assert.equal(latestSourceChange(folder), first);
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(source, later, later);
    assert.ok(latestSourceChange(folder) > first);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("Node engine boundaries agree with the repository requirement", () => {
  for (const value of ["20.19.0", "21.0.0", "22.12.0", "23.2.0", "24.14.0"])
    assert.ok(nodeVersionSupported(value), value);
  for (const value of ["18.20.0", "20.18.0", "22.11.0", "23.1.0"])
    assert.equal(nodeVersionSupported(value), false, value);
});
