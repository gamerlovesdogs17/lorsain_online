import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  checkInstalledPackages,
  localMongoTarget,
  describeRuntimeFailure,
  assertLocalReplicaPrimary,
} from "./check-local-runtime.mjs";

test("a shim cannot conceal missing package metadata, a wrong version or a missing CLI", () => {
  const directory = mkdtempSync(join(tmpdir(), "lorsain-runtime-"));
  try {
    const json = (file, value) => writeFileSync(join(directory, file), JSON.stringify(value));
    json("package.json", {
      dependencies: { eslint: "^10.16.0", vitest: "^5.1.1", next: "^16.4.6" },
    });
    json("package-lock.json", {
      packages: {
        "node_modules/eslint": { version: "10.16.0" },
        "node_modules/vitest": { version: "5.1.1" },
        "node_modules/next": { version: "16.4.6" },
      },
    });
    mkdirSync(join(directory, "node_modules/.bin"), { recursive: true });
    for (const name of ["eslint", "vitest", "next"]) {
      mkdirSync(join(directory, "node_modules", name), { recursive: true });
      writeFileSync(join(directory, "node_modules/.bin", `${name}.cmd`), "placeholder");
    }
    json("node_modules/vitest/package.json", { version: "4.0.0" });
    json("node_modules/next/package.json", { version: "16.4.6", bin: { next: "missing.js" } });
    assert.deepEqual(
      checkInstalledPackages(directory, "win32").map((row) => [row.name, row.problem]),
      [
        ["eslint", "missing or invalid package metadata"],
        ["vitest", "locked version mismatch"],
        ["next", "missing CLI entry: missing.js"],
      ]
    );
  } finally {
    assert.equal(dirname(directory), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith("lorsain-runtime-"));
    rmSync(directory, { recursive: true, force: true });
  }
});

test("the diagnostic accepts only explicitly isolated database names on fixed loopback", () => {
  assert.equal(
    localMongoTarget("lorsain-2-vacant-review"),
    "mongodb://127.0.0.1:27018/lorsain-2-vacant-review?replicaSet=rs0"
  );
  for (const name of [
    "production",
    "lorsain-2-dev?host=remote",
    "lorsain-2-dev/other",
    "mongodb://remote/world",
  ])
    assert.throws(() => localMongoTarget(name), /local development database/);
});

test("runtime failures identify missing browser and local service without disclosing arbitrary error text", () => {
  assert.match(
    describeRuntimeFailure(new Error("Executable doesn't exist at private-path")),
    /Playwright browser executable missing/
  );
  const detail = describeRuntimeFailure({
    name: "MongoServerSelectionError",
    message: "sensitive connection string",
    cause: { code: "ETIMEDOUT" },
  });
  assert.match(detail, /ETIMEDOUT/);
  assert.doesNotMatch(detail, /sensitive connection string/);
  assert.match(
    describeRuntimeFailure({ name: "Error", cause: { code: "ECONNREFUSED" } }),
    /No accepting local service/
  );
  assert.doesNotMatch(
    describeRuntimeFailure({
      name: "mongodb:\/\/private-user:private-password",
      message: "private-password",
    }),
    /private/
  );
});

test("local replica verification requires the exact set and a writable primary", () => {
  assertLocalReplicaPrimary({ setName: "rs0", isWritablePrimary: true });
  assert.throws(() => assertLocalReplicaPrimary({ isWritablePrimary: true }), /Expected isolated/);
  assert.throws(
    () => assertLocalReplicaPrimary({ setName: "other", isWritablePrimary: true }),
    /Expected isolated/
  );
  assert.throws(
    () => assertLocalReplicaPrimary({ setName: "rs0", isWritablePrimary: false }),
    /no writable primary/
  );
});
