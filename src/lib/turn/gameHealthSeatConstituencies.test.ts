import type { Db } from "mongodb";
import { describe, expect, it } from "vitest";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { collectSeatIntegrity } from "./gameHealthSnapshot";

describe("constituency seat integrity", () => {
  it("matches individual mandates by constituency and still rejects unknown or foreign seats", async () => {
    const memory = createInMemoryDb();
    memory.seed("seats", [
      { _id: "TER-terAssembly-C01", countryId: "TER", electionType: "terAssembly", state: "C01" },
      { _id: "TER-terAssembly-C02", countryId: "TER", electionType: "terAssembly", state: "C02" },
    ]);
    memory.seed("electedOfficials", [
      { countryId: "TER", officeType: "terAssembly", state: "province-a", constituencyId: "C01" },
      { countryId: "TER", officeType: "terAssembly", state: "province-b", constituencyId: "C01" },
      { countryId: "TER", officeType: "terAssembly", state: "province-a", constituencyId: "C99" },
      { countryId: "US", officeType: "terAssembly", state: "C01" },
    ]);
    expect(await collectSeatIntegrity(memory as unknown as Db)).toEqual({
      orphanedOfficialCount: 2,
      seatBackedSeatsWithoutOfficials: 1,
    });
  });
});
