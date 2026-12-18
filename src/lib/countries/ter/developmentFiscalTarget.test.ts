import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";

const target = (databaseName: string, hosts: string[]) =>
  ({ databaseName, client: { options: { hosts: hosts.map((host) => ({ host })) } } }) as Db;

describe("approved isolated fiscal policy boundary", () => {
  it("accepts an explicit loopback processing fixture", () => {
    expect(() =>
      assertTerenaDevelopmentFiscalTarget(
        target("lorsain-2-dev-terena-processing-boundary-test", ["127.0.0.1"])
      )
    ).not.toThrow();
  });

  it.each([
    ["lorsain-2-dev-terena-processing-20261217-a9", ["127.0.0.1"]],
    ["lorsain-2-dev-terena-processing-20261217-funded-c2", ["127.0.0.1"]],
    ["lorsain-2-dev-terena-processing-recurring-20261218-e2", ["127.0.0.1"]],
    ["lorsain-2-dev-terena-processing-renewal-20261218-f2", ["127.0.0.1"]],
    ["lorsain-2-dev-terena-opening-20261216-b1", ["127.0.0.1"]],
    ["lorsain-2-vacant-rc-20261214", ["127.0.0.1"]],
    ["a-house-divided", ["127.0.0.1"]],
    ["lorsain-2-dev-terena-processing-boundary-test", ["remote.invalid"]],
    ["lorsain-2-dev-terena-processing-boundary-test", ["localhost", "remote.invalid"]],
    ["lorsain-2-dev-terena-processing-boundary-test", []],
  ])("refuses retained checkpoints, unqualified names and remote hosts: %s", (name, hosts) => {
    expect(() => assertTerenaDevelopmentFiscalTarget(target(name, hosts))).toThrow(
      "isolated loopback"
    );
  });
});
