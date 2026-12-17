import { describe, expect, it } from "vitest";
import { developmentBootstrapTarget, developmentBootstrapUri } from "./developmentBootstrapCli";

const flags = [
  "--preset=2028-default",
  "--qualification=isolated-development",
  "--expect-db=lorsain-2-dev-terena-opening-test",
];

describe("development bootstrap CLI admission", () => {
  it("keeps ordinary invocation on shipping preflight", () => {
    expect(developmentBootstrapTarget(["--preset=2027-default", "--mode=vacant"])).toBeNull();
  });

  it("selects only an explicitly asserted local isolated target", () => {
    expect(developmentBootstrapTarget(flags)).toEqual({
      qualification: "isolated-development",
      developmentTarget: { databaseName: "lorsain-2-dev-terena-opening-test" },
    });
    expect(developmentBootstrapUri("lorsain-2-dev-terena-opening-test")).toBe(
      "mongodb://127.0.0.1:27018/lorsain-2-dev-terena-opening-test?replicaSet=rs0"
    );
  });

  it.each([
    flags.slice(0, 2),
    flags.slice(1),
    [flags[0], flags[2]],
    [...flags, "--reset-reference"],
    [...flags, "--mode=vacant"],
    [...flags, "--skip-regional-council"],
    [...flags, flags[2]],
    [...flags, "--preset=2027-default"],
    [flags[0], flags[1], "--expect-db=lorsain-2-dev"],
    [flags[0], "--qualification=shipping", flags[2]],
  ])("rejects incomplete or conflicting development requests before connecting: %j", (...args) => {
    expect(() => developmentBootstrapTarget(args)).toThrow(/Development bootstrap requires/);
  });

  it.each([
    "a-house-divided",
    "lorsain-2-test-old",
    "lorsain-2-dev-terena-../qa",
    "lorsain-2-dev-terena-x?replicaSet=other",
  ])("rejects a target outside the disposable namespace: %s", (name) => {
    expect(() => developmentBootstrapUri(name)).toThrow();
  });
});
