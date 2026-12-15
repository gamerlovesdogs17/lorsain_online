import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateProfile,
  buildLocalEnvironment,
  assertSupervisorIdentity,
  canRestart,
  assertApplicationIdentity,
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

test("Node engine boundaries agree with the repository requirement", () => {
  for (const value of ["20.19.0", "21.0.0", "22.12.0", "23.2.0", "24.14.0"])
    assert.ok(nodeVersionSupported(value), value);
  for (const value of ["18.20.0", "20.18.0", "22.11.0", "23.1.0"])
    assert.equal(nodeVersionSupported(value), false, value);
});
