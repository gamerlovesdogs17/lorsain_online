import { describe, expect, it } from "vitest";
import { isPlaceholderNpcBill, selectPlaceholderNpcBills } from "./npc-bill-cleanup";

describe("npc bill cleanup predicates", () => {
  it("never deletes enacted laws", () => {
    expect(
      isPlaceholderNpcBill({
        id: "1",
        title: "NPC Legislative Priority 2028-01-01",
        status: "enacted",
        isNpcSponsor: true,
        metadata: { provenance: "npc_placeholder" },
      }),
    ).toBe(false);
  });

  it("never deletes human-sponsored bills", () => {
    expect(
      isPlaceholderNpcBill({
        id: "2",
        title: "NPC Legislative Priority 2028-01-01",
        status: "introduced",
        isNpcSponsor: false,
        metadata: { provenance: "npc_placeholder" },
      }),
    ).toBe(false);
  });

  it("matches seed title or provenance metadata for NPC non-enacted bills", () => {
    expect(
      isPlaceholderNpcBill({
        id: "3",
        title: "NPC Legislative Priority 2028-01-01",
        status: "introduced",
        isNpcSponsor: true,
        metadata: {},
      }),
    ).toBe(true);
    expect(
      isPlaceholderNpcBill({
        id: "4",
        title: "Living Wage Floor Act",
        status: "committee",
        isNpcSponsor: true,
        metadata: { provenance: "npc_placeholder" },
      }),
    ).toBe(true);
  });

  it("does not match ordinary NPC catalogue bills without provenance", () => {
    expect(
      isPlaceholderNpcBill({
        id: "5",
        title: "Living Wage Floor Act",
        status: "introduced",
        isNpcSponsor: true,
        metadata: { provenance: "npc_catalogue" },
      }),
    ).toBe(false);
  });

  it("filters a mixed list", () => {
    const selected = selectPlaceholderNpcBills([
      {
        id: "a",
        title: "NPC Legislative Priority x",
        status: "introduced",
        isNpcSponsor: true,
        metadata: {},
      },
      {
        id: "b",
        title: "Real Act",
        status: "enacted",
        isNpcSponsor: true,
        metadata: { provenance: "npc_placeholder" },
      },
      {
        id: "c",
        title: "Player Act",
        status: "introduced",
        isNpcSponsor: false,
        metadata: {},
      },
    ]);
    expect(selected.map((b) => b.id)).toEqual(["a"]);
  });
});
