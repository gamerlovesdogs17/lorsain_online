import { afterEach, describe, expect, it } from "vitest";
import { getAdminPath, isDefaultAdminPath } from "./admin-path";

describe("getAdminPath", () => {
  const prev = process.env.ADMIN_PATH;

  afterEach(() => {
    if (prev === undefined) delete process.env.ADMIN_PATH;
    else process.env.ADMIN_PATH = prev;
  });

  it("defaults to /admin", () => {
    delete process.env.ADMIN_PATH;
    expect(getAdminPath()).toBe("/admin");
    expect(isDefaultAdminPath()).toBe(true);
  });

  it("normalizes custom unlisted paths", () => {
    process.env.ADMIN_PATH = "ops-secret/";
    expect(getAdminPath()).toBe("/ops-secret");
    expect(isDefaultAdminPath()).toBe(false);
  });
});
