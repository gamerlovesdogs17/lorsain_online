import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ getDb: vi.fn(), findOne: vi.fn(), hello: vi.fn() }));
vi.mock("@/lib/mongodb", async (load) => ({
  ...(await load<typeof import("@/lib/mongodb")>()),
  getDb: fixture.getDb,
}));
import { localDevelopmentStatus as GET } from "./startupLocalStatus";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("MONGODB_URI", "mongodb://127.0.0.1:27018/lorsain-2-vacant-qa?replicaSet=rs0");
  vi.stubEnv("MONGODB_DB", "lorsain-2-vacant-qa");
  vi.stubEnv("MONGO_DB_NAME", "lorsain-2-vacant-qa");
  vi.stubEnv("DISABLE_DEV_BACKGROUND", "1");
  vi.stubEnv("CRON_OWNER", "none");
  fixture.getDb.mockResolvedValue({
    databaseName: "lorsain-2-vacant-qa",
    admin: () => ({ command: fixture.hello }),
    collection: () => ({ findOne: fixture.findOne }),
  });
  fixture.hello.mockResolvedValue({ setName: "rs0", isWritablePrimary: true });
  fixture.findOne.mockResolvedValue({
    _id: "current",
    preset: "2027-default",
    currentTurn: 15,
    isActive: false,
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
describe("local development status", () => {
  it("reports actual database identity and paused world without secrets", async () => {
    const response = await GET(new Request("http://127.0.0.1:3010/api/dev/local-status"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      database: "lorsain-2-vacant-qa",
      writablePrimary: true,
      replicaSet: "rs0",
      backgroundDisabled: true,
      cronOwner: "none",
      world: { currentTurn: 15, isActive: false },
    });
  });
  it.each([
    ["NODE_ENV", "production"],
    ["MONGODB_URI", "mongodb://remote.invalid/test"],
    ["MONGODB_DB", "production"],
    ["MONGODB_DB", "lorsain-2-test-terena-mutated"],
  ])("rejects unsafe %s before connecting", async (name, value) => {
    vi.stubEnv(name, value);
    expect((await GET(new Request("http://127.0.0.1:3010/api/dev/local-status"))).status).toBe(404);
    expect(fixture.getDb).not.toHaveBeenCalled();
  });
  it("does not expose the diagnostic on non-loopback hosts", async () => {
    expect((await GET(new Request("https://example.invalid/api/dev/local-status"))).status).toBe(
      404
    );
    expect(fixture.getDb).not.toHaveBeenCalled();
  });
});
