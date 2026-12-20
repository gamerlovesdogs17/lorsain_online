import { beforeEach, describe, it, expect, vi } from "vitest";
import { createMockDb } from "@/lib/test-utils/mockDb";
vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
describe("signup methods report local authentication only", () => {
  it.each([undefined, false, true])(
    "never advertises Discord linking or external providers (%s)",
    async (required) => {
      const db = createMockDb();
      db.collection("gameConfig");
      db.collectionMocks.gameConfig.findOne.mockResolvedValue(
        required === undefined ? null : { discordLinkRequiredForCharacter: required }
      );
      const { getDb } = await import("@/lib/mongodb");
      vi.mocked(getDb).mockResolvedValue(db as never);
      const { GET } = await import("./route");
      const body = await (await GET()).json();
      expect(body.discordLinkRequired).toBe(false);
      expect(body.email.available).toBe(true);
      for (const provider of ["discord", "google", "apple"]) {
        expect(body[provider]).toEqual({ available: false, reason: "not_configured" });
      }
      expect(body.registration.open).toBe(true);
    }
  );
});
